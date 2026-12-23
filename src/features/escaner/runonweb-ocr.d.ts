export {}

declare module 'suitpay-runonweb-ocr' {
  export class OCR {
    constructor(options: {
      size: 'small'
      onProgress?: (info: { status?: string; progress?: number }) => void
    })
    load(): Promise<void>
    read(input: Blob): Promise<{ text?: string }>
  }
}
