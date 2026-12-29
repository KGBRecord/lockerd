export declare const en: Record<string, string>;
export declare const tr: (lang: string, key: string, ...args: unknown[]) => string;
export declare const say: (lang: string, message: string) => string;
export declare const dateText: (lang: string, date: Date, year: boolean) => string;
export declare const pickLang: (saved: string | null, browser: { language: string; userAgent: string }) => "vi" | "en";
