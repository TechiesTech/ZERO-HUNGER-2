const SMALL_NUMBERS = [
    'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const underThousand = (value) => {
    const words = [];
    if (value >= 100) {
        words.push(`${SMALL_NUMBERS[Math.floor(value / 100)]} Hundred`);
        value %= 100;
    }

    if (value >= 20) {
        words.push(TENS[Math.floor(value / 10)]);
        value %= 10;
    }
    if (value > 0) words.push(SMALL_NUMBERS[value]);
    return words.join(' ');
};

const amountInWords = (amount) => {
    if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new RangeError('Amount must be a non-negative whole number');
    }
    if (amount === 0) return 'Rupees Zero Only';

    const parts = [];
    let remaining = amount;
    for (const [unit, label] of [
        [10000000, 'Crore'],
        [100000, 'Lakh'],
        [1000, 'Thousand'],
    ]) {
        const count = Math.floor(remaining / unit);
        if (count > 0) {
            parts.push(`${underThousand(count)} ${label}`);
            remaining %= unit;
        }
    }

    if (remaining > 0) parts.push(underThousand(remaining));
    return `Rupees ${parts.join(' ')} Only`;
};

export { amountInWords };
