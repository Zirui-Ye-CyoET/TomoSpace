// Structural interface: file metadata and half-open byte ranges.
// Source implementations may lazily populate size on the first read.
export class LocalVolumeSource {
  constructor(file) {
    this.file = file;
  }
  get size() {
    return this.file.size;
  }
  readRange(start, end) {
    return this.file.slice(start, end).arrayBuffer();
  }
}

// A volume provider must support these operations without any DOM access.
// The adapter receives the decoder so the binary parser can also use
// independent range readers in unit tests.
export class VolumeSource {
  constructor(file, decoder, reader = new LocalVolumeSource(file)) {
    this.file = file;
    this.decoder = decoder;
    this.reader = reader;
  }
  async getMetadata() {
    const h = new DataView(await this.reader.readRange(0, 1024));
    const { shape, order, spacing, mode, stride } = this.decoder.parseHeader(
      h,
      this.reader.size,
    );
    return { shape, order, spacing, mode, stride };
  }
  getPreview() {
    return this.decoder.readMRC(this.file, null, true, null, this.reader);
  }
  getVolume(progress) {
    return this.decoder.readMRC(this.file, progress, false, null, this.reader);
  }
  getMask(reference, progress) {
    return this.decoder.readMRC(
      this.file,
      progress,
      false,
      reference,
      this.reader,
    );
  }
}
