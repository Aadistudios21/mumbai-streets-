declare module 'pbf' {
  export class PbfReader {
    buf: Uint8Array;
    pos: number;
    type: number;
    length: number;
    constructor(buffer?: Uint8Array | ArrayBuffer);
    destroy(): void;
  }
}
