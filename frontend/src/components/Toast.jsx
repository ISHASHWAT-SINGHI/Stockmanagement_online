import { AlertTriangle, CheckCircle, XCircle, Info, X } from 'lucide-react';
import { useToast } from '../hooks/useToast';

const icons = {
    success: <CheckCircle size={16} color="var(--success)" />,
    error: <XCircle size={16} color="var(--danger)" />,
    warning: <AlertTriangle size={16} color="var(--warning)" />,
    info: <Info size={16} color="var(--info)" />,
};

export default function Toast() {
    const { toasts, removeToast } = useToast();

    return (
        <div className="toast-container" role="status">
            {toasts.map(t => (
                <div key={t.id} className={`toast toast-${t.type}`}>
                    {icons[t.type]}
                    <span style={{ flex: 1 }}>{t.message}</span>
                    <button className="btn-icon" onClick={() => removeToast(t.id)} aria-label="Dismiss">
                        <X size={13} />
                    </button>
                </div>
            ))}
        </div>
    );
}
