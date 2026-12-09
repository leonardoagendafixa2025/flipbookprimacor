declare module 'page-flip' {
  export class PageFlip {
    constructor(element: HTMLElement, settings: Record<string, unknown>);
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void;
    on(event: string, callback: (e: { data: number }) => void): void;
    getCurrentPageIndex(): number;
    turnToPage(page: number): void;
    flipNext(): void;
    flipPrev(): void;
    destroy(): void;
  }
}
