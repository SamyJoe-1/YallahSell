export interface ImageSize {
    width: number;
    height: number;
}
export declare function imageSize(ref: string): Promise<ImageSize | null>;
