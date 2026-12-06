import React, { useState } from 'react';
import { Phone, PhoneCall, X, Copy, Check, Users, Building2, MessageSquare } from 'lucide-react';
import { CallTarget } from '../../types';

interface CallDialogModalProps {
  target: CallTarget;
  onClose: () => void;
  onLogCall: (target: CallTarget, note: string) => void;
}

export const CallDialogModal: React.FC<CallDialogModalProps> = ({
  target,
  onClose,
  onLogCall,
}) => {
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [logged, setLogged] = useState(false);

  const sanitizedTel = target.phone.replace(/[^\d+]/g, '');

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(target.phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleRecordCall = () => {
    onLogCall(
      target,
      note.trim() || `Agent initiated voice call to ${target.recipientRole} (${target.recipientName})`
    );
    setLogged(true);
    setTimeout(() => {
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden">
        {/* Header */}
        <div className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between border-b border-emerald-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-800 flex items-center justify-center">
              <PhoneCall className="w-4 h-4 text-emerald-200" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Initiate Field Call</h3>
              <p className="text-[11px] text-emerald-200/90">
                Direct outreach & engagement audit log
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px] uppercase tracking-wide">
                {target.recipientRole}
              </span>
              {target.hubName && (
                <span className="text-[11px] text-stone-500 flex items-center gap-1">
                  <Building2 className="w-3 h-3" />
                  {target.hubName}
                </span>
              )}
            </div>

            <div className="text-base font-bold text-stone-900">{target.recipientName}</div>

            {target.groupName && (
              <div className="text-[11px] text-stone-600 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-stone-400" />
                <span>Group: {target.groupName}</span>
              </div>
            )}

            <div className="pt-2 border-t border-stone-200 flex items-center justify-between">
              <span className="font-mono text-sm font-bold text-emerald-800">{target.phone}</span>
              <button
                type="button"
                onClick={handleCopyNumber}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 text-[11px] font-semibold"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {target.recipientRole === 'Farmer' && target.groupName && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              Note: Group-wide coordination for <strong>{target.groupName}</strong> is primarily routed through the Farmer Group Head.
            </div>
          )}

          {/* Call Initiation Link */}
          <a
            href={`tel:${sanitizedTel}`}
            onClick={() =>
              onLogCall(
                target,
                note.trim() || `Placed tel: call to ${target.recipientName} (${target.phone})`
              )
            }
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm shadow-xs transition"
          >
            <Phone className="w-4 h-4" />
            <span>Dial {target.phone} Now</span>
          </a>

          {/* Engagement Log Note */}
          <div className="space-y-1.5 pt-2 border-t border-stone-200">
            <label className="block font-semibold text-stone-700 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-stone-400" />
              <span>Call Purpose / Outcome Note (Audit Trail)</span>
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Scheduled field boundary survey / Confirmed fertilizer pickup with group head..."
              className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none text-xs"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="bg-stone-50 border-t border-stone-200 px-5 py-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 font-semibold text-xs"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleRecordCall}
            disabled={logged}
            className="px-4 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:bg-emerald-700 text-white font-semibold text-xs"
          >
            {logged ? 'Logged to Audit Trail' : 'Log Call Activity'}
          </button>
        </div>
      </div>
    </div>
  );
};
