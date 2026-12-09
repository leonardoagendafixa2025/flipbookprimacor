declare module 'page-flip' {
  export class PageFlip {
    constructor(element: HTMLElement, settings: Record<string, unknown>);
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void;
    loadFromImages(imagesHref: string[]): void;
    updateFromImages(imagesHref: string[]): void;
    on(event: 'flip', callback: (e: { data: number }) => void): void;
    on(event: 'changeState', callback: (e: { data: string }) => void): void;
    on(event: string, callback: (e: { data: unknown }) => void): void;
    getCurrentPageIndex(): number;
    turnToPage(page: number): void;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    destroy(): void;
  }
}
