import { useState } from 'react';
import { formatCompactCurrency, formatCurrency } from '../utils/format';

const parseDay = (value) => new Date(`${value}T00:00:00`);
const fullDate = (value) => parseDay(value).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });

// A round axis maximum that splits into two or more equal, round steps.
function getTicks(highest) {
    if (highest <= 0) return [0];
    const base = 10 ** Math.floor(Math.log10(highest / 2));
    const step = [1, 2, 2.5, 5, 10].map((factor) => factor * base).find((size) => highest / size <= 4);
    return Array.from({ length: Math.ceil(highest / step) + 1 }, (_, index) => index * step);
}

export default function SalesChart({ days }) {
    const [active, setActive] = useState(null);
    const highest = Math.max(...days.map((day) => day.total));
    const ticks = getTicks(highest);
    const top = ticks.at(-1) || 1;
    const highestIndex = days.findIndex((day) => day.total === highest);

    return (
        <div className="chart">
            <div className="chart__plot" onMouseLeave={() => setActive(null)}>
                {ticks.map((tick) => (
                    <div key={tick} className="chart__line" style={{ bottom: `${(tick / top) * 100}%` }}>
                        <span>{formatCompactCurrency(tick)}</span>
                    </div>
                ))}
                <div className="chart__columns">
                    {days.map((day, index) => (
                        <button
                            key={day.date}
                            type="button"
                            className="chart__column"
                            aria-label={`${fullDate(day.date)}: ${formatCurrency(day.total)}, ${day.bills} bills`}
                            onMouseEnter={() => setActive(index)}
                            onFocus={() => setActive(index)}
                            onBlur={() => setActive(null)}
                            onClick={() => setActive(index)}
                        >
                            <span className="chart__bar" style={{ height: `${(day.total / top) * 100}%` }}>
                                {highest > 0 && index === highestIndex && active === null && <span className="chart__value">{formatCompactCurrency(day.total)}</span>}
                            </span>
                            {active === index && (
                                <span className="chart__tooltip" style={{ bottom: `calc(${(day.total / top) * 100}% + 8px)` }}>
                                    <strong>{formatCurrency(day.total)}</strong>
                                    <span>{day.bills} {day.bills === 1 ? 'bill' : 'bills'}</span>
                                    <span>{fullDate(day.date)}</span>
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            </div>
            <div className="chart__labels" aria-hidden="true">
                {days.map((day, index) => (
                    <span key={day.date}>{index === days.length - 1 ? 'Today' : parseDay(day.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}</span>
                ))}
            </div>
        </div>
    );
}
