const LANGUAGE_REQUESTS = [
    { language: "mixed", patterns: [/\b(mixed language|mix (swahili|kiswahili) and english|kiswahili na english)\b/i] },
    { language: "sheng", patterns: [/\b(in|using|use|kwa|in this language)\s+sheng\b/i, /\bniambie kwa sheng\b/i] },
    { language: "sw", patterns: [/\b(in|using|use|kwa|ongea kwa|jibu kwa|nijibu kwa)\s+(swahili|kiswahili)\b/i, /\b(swahili|kiswahili)\s+(please|tafadhali)\b/i] },
    { language: "en", patterns: [/\b(in|using|use|speak|reply|respond|answer me in)\s+english\b/i, /\benglish please\b/i] }
];

const detectRequestedLanguage = message => {
    if (typeof message !== "string") return null;
    const normalized = message.trim().toLowerCase();
    for (const request of LANGUAGE_REQUESTS) {
        if (request.patterns.some(pattern => pattern.test(normalized))) return request.language;
    }
    return null;
};

const detectLanguage = message => {
    if (typeof message !== "string" || !message.trim()) return "unknown";
    const requested = detectRequestedLanguage(message);
    if (requested) return requested;

    const words = new Set(message.toLowerCase().match(/[a-z]+/g) || []);
    const swahiliWords = new Set([
        "habari", "jambo", "tafadhali", "asante", "sana", "nina", "nataka", "yangu", "yako", "hii", "hiyo", "haifanyi", "haiwaki", "imeharibika", "nisaidie", "naomba", "shida", "vipi", "ndio", "ndiyo", "hapana", "wapi", "lini", "kifaa", "taa", "inawaka", "chaji", "haichaji", "joto", "harufu", "imezima", "imejaa", "unaweza", "na", "ni", "kwa", "ya", "wa", "lakini", "leo", "jana", "sasa", "ndani", "nje"
    ]);
    const shengWords = new Set(["niaje", "maze", "manze", "rada", "poa", "fiti", "msee", "uko", "noma", "dem", "budako", "sai", "ajab", "kwani", "form", "vibe"]);
    const swahiliCount = [...words].filter(word => swahiliWords.has(word)).length;
    const shengCount = [...words].filter(word => shengWords.has(word)).length;

    if (shengCount >= 2 || (shengCount > 0 && swahiliCount > 0)) return "sheng";
    if (swahiliCount >= 2) return "sw";
    if (swahiliCount === 1 && words.size > 4) return "mixed";
    return "en";
};

module.exports = { detectLanguage, detectRequestedLanguage };
