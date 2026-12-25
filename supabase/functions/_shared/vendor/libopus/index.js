import createLibopusModule from "./generated/libopus.generated.mjs";
export const Application = {
    Voip: 2048,
    Audio: 2049,
    RestrictedLowDelay: 2051,
};
export const Signal = {
    Auto: -1000,
    Voice: 3001,
    Music: 3002,
};
export const Bitrate = {
    Auto: -1000,
    Max: -1,
};
export const Bandwidth = {
    Narrowband: 1101,
    Mediumband: 1102,
    Wideband: 1103,
    Superwideband: 1104,
    Fullband: 1105,
};
export const EncoderCtl = {
    SetApplication: 4000,
    SetBitrate: 4002,
    SetMaxBandwidth: 4004,
    SetVbr: 4006,
    SetBandwidth: 4008,
    SetComplexity: 4010,
    SetInBandFec: 4012,
    SetPacketLossPercent: 4014,
    SetDtx: 4016,
    SetVbrConstraint: 4020,
    SetForceChannels: 4022,
    SetSignal: 4024,
    SetLsbDepth: 4036,
    SetExpertFrameDuration: 4040,
    SetPredictionDisabled: 4042,
    SetPhaseInversionDisabled: 4046,
};
export const DecoderCtl = {
    SetGain: 4034,
    SetPhaseInversionDisabled: 4046,
};
const DEFAULT_CHANNELS = 2;
const DEFAULT_FRAME_DURATION_MS = 20;
const MAX_PACKET_DURATION_MS = 120;
const DEFAULT_MAX_PACKET_BYTES = 4000;
const MAX_ENCODER_PACKET_BYTES = 1276 * 6;
const MIN_I32 = -0x8000_0000;
const MAX_I32 = 0x7fff_ffff;
const DEFAULT_SAMPLE_RATE = 48_000;
const DECODER_INTEGER_CTL_REQUESTS = new Set(Object.values(DecoderCtl));
const ENCODER_INTEGER_CTL_REQUESTS = new Set(Object.values(EncoderCtl));
const ENCODE_FRAME_DURATIONS_MS = [2.5, 5, 10, 20, 40, 60];
const VALID_SAMPLE_RATES = [8000, 12000, 16000, 24000, 48000];
let modulePromise;
export async function loadLibopus() {
    const module = await getModule();
    return { version: module.UTF8ToString(module._opus_get_version_string()) };
}
export async function createEncoder(options = {}) {
    const module = await getModule();
    return new WasmOpusEncoder(module, normalizeEncoderOptions(options));
}
export async function createDecoder(options = {}) {
    const module = await getModule();
    return new WasmOpusDecoder(module, options);
}
export async function getPacketInfo(packet, options = {}) {
    const sampleRate = normalizeSampleRate(options.sampleRate);
    if (packet.byteLength === 0) {
        throw new RangeError("packet must not be empty");
    }
    const module = await getModule();
    const packetPtr = checkedMalloc(module, packet.byteLength);
    try {
        module.HEAPU8.set(packet, packetPtr);
        const samples = checkOpusResult(module, module._oc_packet_validate_decode(packetPtr, packet.byteLength, sampleRate), "getPacketInfo");
        const samplesPerFrame = module._opus_packet_get_samples_per_frame(packetPtr, sampleRate);
        const channels = module._opus_packet_get_nb_channels(packetPtr);
        if (channels !== 1 && channels !== 2) {
            throw new OpusError(channels, `libopus getPacketInfo failed (${channels}): invalid channel count`);
        }
        const bandwidth = checkOpusResult(module, module._opus_packet_get_bandwidth(packetPtr), "getPacketInfo");
        validateBandwidth(bandwidth, "packet bandwidth");
        return {
            bandwidth,
            channels,
            durationMs: (samples / sampleRate) * 1000,
            frames: samples / samplesPerFrame,
            samples,
            samplesPerFrame,
            sampleRate,
        };
    }
    finally {
        module._free(packetPtr);
    }
}
class WasmBuffer {
    module;
    #bytes = 0;
    #ptr = 0;
    constructor(module) {
        this.module = module;
    }
    ensure(requiredBytes) {
        if (this.#ptr !== 0 && this.#bytes >= requiredBytes) {
            return this.#ptr;
        }
        const nextPtr = checkedMalloc(this.module, requiredBytes);
        this.free();
        this.#ptr = nextPtr;
        this.#bytes = requiredBytes;
        return this.#ptr;
    }
    free() {
        if (this.#ptr !== 0) {
            this.module._free(this.#ptr);
        }
        this.#ptr = 0;
        this.#bytes = 0;
    }
}
class WasmOpusEncoder {
    application;
    channels;
    frameSize;
    sampleRate;
    #module;
    #packet;
    #pcm;
    #ptr;
    constructor(module, options) {
        this.#module = module;
        this.#packet = new WasmBuffer(module);
        this.#pcm = new WasmBuffer(module);
        this.application = options.application;
        this.channels = options.channels;
        this.frameSize = options.frameSize;
        this.sampleRate = options.sampleRate;
        this.#ptr = createCodecHandle(module, "createEncoder", (errorPtr) => module._opus_encoder_create(options.sampleRate, options.channels, options.application, errorPtr));
        try {
            this.setBitrate(options.bitrate);
            this.setComplexity(options.complexity);
            this.setDtx(options.dtx);
            this.setFec(options.fec);
            if (options.maxBandwidth !== undefined) {
                this.setMaxBandwidth(options.maxBandwidth);
            }
            this.setPacketLossPercent(options.packetLossPercent);
            this.setSignal(options.signal);
            if (options.vbr !== undefined) {
                this.setVbr(options.vbr);
            }
            if (options.vbrConstraint !== undefined) {
                this.setVbrConstraint(options.vbrConstraint);
            }
        }
        catch (error) {
            this.free();
            throw error;
        }
    }
    encode(pcm, options = {}) {
        return this.#encode(pcm, options, false);
    }
    encodeFloat(pcm, options = {}) {
        return this.#encode(pcm, options, true);
    }
    #encode(pcm, options, float) {
        this.#assertLive();
        const frameSize = options.frameSize ?? this.frameSize;
        validateEncodeFrameSize(frameSize, this.sampleRate);
        const input = float || pcm instanceof Uint8Array
            ? pcm
            : new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
        const expectedSamples = frameSize * this.channels;
        if (float) {
            if (input.length !== expectedSamples) {
                throw new RangeError(`Float32 PCM frame has ${input.length} samples; expected ${expectedSamples} for ${frameSize} samples and ${this.channels} channel(s)`);
            }
        }
        else if (input.byteLength !== expectedSamples * 2) {
            throw new RangeError(`PCM frame has ${input.byteLength} bytes; expected ${expectedSamples * 2} for ${frameSize} samples and ${this.channels} channel(s)`);
        }
        const maxPacketBytes = options.maxPacketBytes ?? DEFAULT_MAX_PACKET_BYTES;
        validateIntegerRange(maxPacketBytes, 1, MAX_I32, "maxPacketBytes");
        // libopus 1.6.1 caps its effective budget at 1276 * 6, but long-frame
        // repacketization allocates stack scratch from the supplied capacity.
        const packetCapacity = Math.min(maxPacketBytes, MAX_ENCODER_PACKET_BYTES);
        const pcmPtr = this.#pcm.ensure(input.byteLength);
        const packetPtr = this.#packet.ensure(packetCapacity);
        // Allocations can replace heap views; keep format-specific writes after both.
        if (float) {
            this.#module.HEAPF32.set(input, pcmPtr >> 2);
        }
        else {
            this.#module.HEAPU8.set(input, pcmPtr);
        }
        const encodedBytes = checkOpusResult(this.#module, this.#module[float ? "_opus_encode_float" : "_opus_encode"](this.#ptr, pcmPtr, frameSize, packetPtr, packetCapacity), float ? "encodeFloat" : "encode");
        return this.#module.HEAPU8.slice(packetPtr, packetPtr + encodedBytes);
    }
    encodeFrames(frames, options = {}) {
        this.#assertLive();
        return frames.map((frame) => this.encode(frame, options));
    }
    encodeFloatFrames(frames, options = {}) {
        this.#assertLive();
        return frames.map((frame) => this.encodeFloat(frame, options));
    }
    encoderCtl(request, value) {
        this.#assertLive();
        validateCtl("encoderCtl", request, value);
        checkOpusResult(this.#module, this.#module._oc_encoder_ctl(this.#ptr, request, value), "encoderCtl");
        if (request === EncoderCtl.SetApplication && isApplication(value)) {
            this.application = value;
        }
    }
    setBitrate(bitrate) {
        this.encoderCtl(EncoderCtl.SetBitrate, normalizeBitrate(bitrate));
    }
    getBitrate() {
        this.#assertLive();
        return checkOpusResult(this.#module, this.#module._oc_encoder_ctl_get_bitrate(this.#ptr), "getBitrate");
    }
    getLookahead() {
        this.#assertLive();
        return checkOpusResult(this.#module, this.#module._oc_encoder_ctl_get_lookahead(this.#ptr), "getLookahead");
    }
    getInDtx() {
        this.#assertLive();
        const inDtx = checkOpusResult(this.#module, this.#module._oc_encoder_ctl_get_in_dtx(this.#ptr), "getInDtx");
        return inDtx !== 0;
    }
    setComplexity(complexity) {
        validateIntegerRange(complexity, 0, 10, "complexity");
        this.encoderCtl(EncoderCtl.SetComplexity, complexity);
    }
    setDtx(enabled) {
        this.encoderCtl(EncoderCtl.SetDtx, enabled ? 1 : 0);
    }
    setFec(enabled) {
        this.encoderCtl(EncoderCtl.SetInBandFec, enabled ? 1 : 0);
    }
    setMaxBandwidth(bandwidth) {
        validateBandwidth(bandwidth, "maxBandwidth");
        this.encoderCtl(EncoderCtl.SetMaxBandwidth, bandwidth);
    }
    setPacketLossPercent(percentage) {
        validateIntegerRange(percentage, 0, 100, "packetLossPercent");
        this.encoderCtl(EncoderCtl.SetPacketLossPercent, percentage);
    }
    setSignal(signal) {
        validateSignal(signal);
        this.encoderCtl(EncoderCtl.SetSignal, signal);
    }
    setVbr(enabled) {
        this.encoderCtl(EncoderCtl.SetVbr, enabled ? 1 : 0);
    }
    setVbrConstraint(enabled) {
        this.encoderCtl(EncoderCtl.SetVbrConstraint, enabled ? 1 : 0);
    }
    reset() {
        this.#assertLive();
        checkOpusResult(this.#module, this.#module._oc_reset_encoder(this.#ptr), "resetEncoder");
    }
    free() {
        if (!this.#ptr)
            return;
        this.#packet.free();
        this.#pcm.free();
        this.#module._opus_encoder_destroy(this.#ptr);
        this.#ptr = 0;
    }
    [Symbol.dispose]() {
        this.free();
    }
    #assertLive() {
        if (!this.#ptr) {
            throw new Error("OpusEncoder has been freed");
        }
    }
}
class WasmOpusDecoder {
    channels;
    maxFrameSize;
    sampleRate;
    #module;
    #packet;
    #pcm;
    #ptr;
    constructor(module, options) {
        const { channels, sampleRate } = normalizeCodecOptions(options);
        this.channels = channels;
        this.sampleRate = sampleRate;
        this.maxFrameSize = options.maxFrameSize ?? samplesForDuration(sampleRate, MAX_PACKET_DURATION_MS);
        validateDecodeCapacity(this.maxFrameSize, sampleRate);
        this.#module = module;
        this.#packet = new WasmBuffer(module);
        this.#pcm = new WasmBuffer(module);
        this.#ptr = createCodecHandle(module, "createDecoder", (errorPtr) => module._opus_decoder_create(sampleRate, channels, errorPtr));
    }
    decode(packet, options = {}) {
        return this.#decode(packet, options, false);
    }
    decodeFloat(packet, options = {}) {
        return this.#decode(packet, options, true);
    }
    #decode(packet, options, float) {
        this.#assertLive();
        const { decodeFec } = options;
        let frameSize;
        if (packet === null || decodeFec) {
            frameSize = options.frameSize ?? options.maxFrameSize
                ?? samplesForDuration(this.sampleRate, DEFAULT_FRAME_DURATION_MS);
            validatePlcFrameSize(frameSize, this.sampleRate);
        }
        else {
            frameSize = options.maxFrameSize ?? this.maxFrameSize;
            validateDecodeCapacity(frameSize, this.sampleRate);
        }
        if (packet === null && decodeFec) {
            throw new RangeError("decodeFec requires a packet");
        }
        if (packet?.byteLength === 0) {
            throw new RangeError("packet must not be empty; use null or decodePacketLoss() for PLC");
        }
        const pcmPtr = this.#pcm.ensure(frameSize * this.channels * (float ? 4 : 2));
        let packetPtr = 0;
        if (packet !== null) {
            packetPtr = this.#packet.ensure(packet.byteLength);
            this.#module.HEAPU8.set(packet, packetPtr);
        }
        const operation = packet === null
            ? (float ? "decodePacketLossFloat" : "decodePacketLoss")
            : (float ? "decodeFloat" : "decode");
        const decodedSamples = checkOpusResult(this.#module, this.#module[float ? "_opus_decode_float" : "_opus_decode"](this.#ptr, packetPtr, packet?.byteLength ?? 0, pcmPtr, frameSize, decodeFec ? 1 : 0), operation);
        const sampleCount = decodedSamples * this.channels;
        // Read the current heap after native decoding and return an owned copy.
        return float
            ? this.#module.HEAPF32.slice(pcmPtr >> 2, (pcmPtr >> 2) + sampleCount)
            : this.#module.HEAP16.slice(pcmPtr >> 1, (pcmPtr >> 1) + sampleCount);
    }
    decodeFrames(packets, options = {}) {
        this.#assertLive();
        return packets.map((packet) => this.decode(packet, options));
    }
    decodeFloatFrames(packets, options = {}) {
        this.#assertLive();
        return packets.map((packet) => this.decodeFloat(packet, options));
    }
    decodePacketLoss(frameSize = samplesForDuration(this.sampleRate, DEFAULT_FRAME_DURATION_MS)) {
        return this.decode(null, { frameSize });
    }
    decodePacketLossFloat(frameSize = samplesForDuration(this.sampleRate, DEFAULT_FRAME_DURATION_MS)) {
        return this.decodeFloat(null, { frameSize });
    }
    decoderCtl(request, value) {
        this.#assertLive();
        validateCtl("decoderCtl", request, value);
        checkOpusResult(this.#module, this.#module._oc_decoder_ctl(this.#ptr, request, value), "decoderCtl");
    }
    reset() {
        this.#assertLive();
        checkOpusResult(this.#module, this.#module._oc_reset_decoder(this.#ptr), "resetDecoder");
    }
    free() {
        if (!this.#ptr)
            return;
        this.#packet.free();
        this.#pcm.free();
        this.#module._opus_decoder_destroy(this.#ptr);
        this.#ptr = 0;
    }
    [Symbol.dispose]() {
        this.free();
    }
    #assertLive() {
        if (!this.#ptr) {
            throw new Error("OpusDecoder has been freed");
        }
    }
}
export class OpusError extends Error {
    code;
    codeName;
    operation;
    constructor(code, message, operation) {
        super(message);
        this.name = "OpusError";
        this.code = code;
        this.codeName = resolveOpusErrorCodeName(code);
        this.operation = operation;
    }
}
export const OpusErrorCode = {
    BadArg: -1,
    BufferTooSmall: -2,
    InternalError: -3,
    InvalidPacket: -4,
    Unimplemented: -5,
    InvalidState: -6,
    AllocFail: -7,
};
export function isOpusError(error) {
    if (error instanceof OpusError) {
        return true;
    }
    if (error === null || typeof error !== "object")
        return false;
    const candidate = error;
    return (candidate.name === "OpusError" &&
        typeof candidate.message === "string" &&
        typeof candidate.code === "number" &&
        (typeof candidate.codeName === "string" || candidate.codeName === undefined) &&
        (typeof candidate.operation === "string" || candidate.operation === undefined));
}
function getModule() {
    modulePromise ??= createLibopusModule();
    return modulePromise;
}
function resolveOpusErrorCodeName(code) {
    for (const [name, value] of Object.entries(OpusErrorCode)) {
        if (value === code) {
            return name;
        }
    }
    return undefined;
}
function createOpusError(module, code, operation) {
    const message = module.UTF8ToString(module._opus_strerror(code));
    return new OpusError(code, `libopus ${operation} failed (${code}): ${message}`, operation);
}
function checkOpusResult(module, code, operation) {
    if (code < 0) {
        throw createOpusError(module, code, operation);
    }
    return code;
}
function isApplication(value) {
    return Object.values(Application).some((mode) => mode === value);
}
function normalizeEncoderOptions(options) {
    const { sampleRate, channels } = normalizeCodecOptions(options);
    const application = options.application ?? Application.Audio;
    if (!isApplication(application)) {
        throw new RangeError("application must be Application.Voip, Application.Audio, or Application.RestrictedLowDelay");
    }
    const frameSize = options.frameSize ?? samplesForDuration(sampleRate, DEFAULT_FRAME_DURATION_MS);
    validateEncodeFrameSize(frameSize, sampleRate);
    if (options.maxBandwidth !== undefined) {
        validateBandwidth(options.maxBandwidth, "maxBandwidth");
    }
    const complexity = options.complexity ?? 10;
    validateIntegerRange(complexity, 0, 10, "complexity");
    const packetLossPercent = options.packetLossPercent ?? 0;
    validateIntegerRange(packetLossPercent, 0, 100, "packetLossPercent");
    const signal = options.signal ?? Signal.Auto;
    validateSignal(signal);
    return {
        application,
        bitrate: normalizeBitrate(options.bitrate ?? 64_000),
        channels,
        complexity,
        dtx: options.dtx ?? false,
        fec: options.fec ?? false,
        frameSize,
        maxBandwidth: options.maxBandwidth,
        packetLossPercent,
        sampleRate,
        signal,
        vbr: options.vbr,
        vbrConstraint: options.vbrConstraint,
    };
}
function samplesForDuration(sampleRate, durationMs) {
    return (sampleRate / 1000) * durationMs;
}
function normalizeSampleRate(rate) {
    const sampleRate = rate ?? DEFAULT_SAMPLE_RATE;
    if (!VALID_SAMPLE_RATES.includes(sampleRate)) {
        throw new RangeError("sampleRate must be 8000, 12000, 16000, 24000, or 48000");
    }
    return sampleRate;
}
function normalizeCodecOptions(options) {
    const sampleRate = normalizeSampleRate(options.sampleRate);
    const channels = options.channels ?? DEFAULT_CHANNELS;
    if (channels !== 1 && channels !== 2) {
        throw new RangeError("channels must be 1 or 2");
    }
    return { sampleRate, channels };
}
function normalizeBitrate(bitrate) {
    if (bitrate === "auto") {
        return Bitrate.Auto;
    }
    if (bitrate === "max") {
        return Bitrate.Max;
    }
    if (bitrate === Bitrate.Auto || bitrate === Bitrate.Max) {
        return bitrate;
    }
    validateIntegerRange(bitrate, 1, MAX_I32, "bitrate");
    return bitrate;
}
function validateSignal(signal) {
    if (!Object.values(Signal).includes(signal)) {
        throw new RangeError("signal must be Signal.Auto, Signal.Voice, or Signal.Music");
    }
}
function validateBandwidth(bandwidth, name) {
    if (!Object.values(Bandwidth).some((value) => value === bandwidth)) {
        throw new RangeError(`${name} must be Bandwidth.Narrowband, Bandwidth.Mediumband, Bandwidth.Wideband, Bandwidth.Superwideband, or Bandwidth.Fullband`);
    }
}
function validateEncodeFrameSize(frameSize, sampleRate) {
    if (!Number.isInteger(frameSize) || !ENCODE_FRAME_DURATIONS_MS.includes(frameSize / (sampleRate / 1000))) {
        const validFrameSizes = ENCODE_FRAME_DURATIONS_MS.map((ms) => samplesForDuration(sampleRate, ms));
        throw new RangeError(`frameSize must be one of ${validFrameSizes.join(", ")} samples at ${sampleRate} Hz`);
    }
}
function validateDecodeCapacity(frameSize, sampleRate) {
    const maxFrameSize = samplesForDuration(sampleRate, MAX_PACKET_DURATION_MS);
    if (!Number.isInteger(frameSize) || frameSize <= 0 || frameSize > maxFrameSize) {
        throw new RangeError(`maxFrameSize must be an integer from 1 to ${maxFrameSize} samples at ${sampleRate} Hz`);
    }
}
function validatePlcFrameSize(frameSize, sampleRate) {
    const minFrameSize = samplesForDuration(sampleRate, 2.5);
    const maxFrameSize = samplesForDuration(sampleRate, MAX_PACKET_DURATION_MS);
    if (!Number.isInteger(frameSize) ||
        frameSize < minFrameSize ||
        frameSize > maxFrameSize ||
        frameSize % minFrameSize !== 0) {
        throw new RangeError(`frameSize must be a multiple of ${minFrameSize} samples from ${minFrameSize} to ${maxFrameSize} at ${sampleRate} Hz`);
    }
}
function validateCtl(operation, request, value) {
    if (!Number.isInteger(request)) {
        throw new RangeError("request must be an integer");
    }
    validateIntegerRange(value, MIN_I32, MAX_I32, "value");
    const supported = operation === "encoderCtl" ? ENCODER_INTEGER_CTL_REQUESTS : DECODER_INTEGER_CTL_REQUESTS;
    if (!supported.has(request)) {
        throw new RangeError(`${operation} only supports integer setter requests`);
    }
}
function validateIntegerRange(value, min, max, name) {
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new RangeError(`${name} must be an integer from ${min} to ${max}`);
    }
}
function createCodecHandle(module, operation, create) {
    const errorPtr = checkedMalloc(module, 4);
    try {
        const ptr = create(errorPtr);
        const error = module.HEAP32[errorPtr >> 2] ?? 0;
        if (!ptr || error !== 0) {
            throw createOpusError(module, error, operation);
        }
        return ptr;
    }
    finally {
        module._free(errorPtr);
    }
}
function checkedMalloc(module, bytes) {
    validateIntegerRange(bytes, 1, MAX_I32, "malloc size");
    const ptr = module._malloc(bytes);
    if (ptr === 0) {
        throw new Error(`WASM malloc failed for ${bytes} bytes`);
    }
    return ptr;
}
