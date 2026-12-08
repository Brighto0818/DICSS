
const detectLanguage = (message) => {
    if (!message || typeof message !== "string") {
        return "unknown";
    }

    const text = message.toLowerCase();

    // Common Kiswahili words
    const swahiliWords = [
        "habari", "jambo", "tafadhali", "asante",
        "sana", "nina", "nataka", "yangu",
        "yako", "hii", "hiyo", "haifanyi",
        "haiwaki", "imeharibika", "nisaidie",
        "naomba", "shida", "vipi", "ndio"
    ];

    // Common Sheng expressions
    const shengWords = [
        "niaje", "sasa", "maze", "manze",
        "rada", "poa", "fiti", "msee",
        "uko", "rada", "noma", "dem"
    ];

    // Count language indicators
    const swahiliCount = swahiliWords.filter(word =>
        text.includes(word)
    ).length;

    const shengCount = shengWords.filter(word =>
        text.includes(word)
    ).length;

    const hasSwahili = swahiliCount > 0;
    const hasSheng = shengCount > 0;

    // Identify Sheng where clear Sheng expressions appear
    if (hasSheng && hasSwahili) {
        return "mixed";
    }

    if (hasSheng) {
        return "sheng";
    }

    if (hasSwahili) {
        return "sw";
    }

    // Default assumption for this first version
    return "en";
};

module.exports = {
    detectLanguage
};
