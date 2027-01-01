const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeMoney = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const compactMoney = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

const withSign = (formatter, value) => {
    const amount = Number(value || 0);
    return `${amount < 0 ? '-' : ''}₹${formatter.format(Math.abs(amount))}`;
};

export const formatCurrency = (value) => withSign(money, value);
export const formatWholeCurrency = (value) => withSign(wholeMoney, value);
export const formatCompactCurrency = (value) => withSign(Math.abs(value) < 10000 ? wholeMoney : compactMoney, value);

// Local calendar date as YYYY-MM-DD (toISOString would give the UTC date).
export function toInputDate(date = new Date()) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}
