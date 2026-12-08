import { Trash2 } from 'lucide-react';
import { formatHumanDate } from '@/lib/engine/dateUtils';
import type { BuyerResponseState, FollowUpEntry } from '@/lib/storage';

interface FollowUpTrackerCardProps {
  followUps: FollowUpEntry[];
  onUpdateFollowUp: (
    id: string,
    patch: Partial<
      Pick<
        FollowUpEntry,
        'status' | 'buyerResponded' | 'paymentReceived' | 'promisedDate' | 'notes' | 'completedAt'
      >
    >,
  ) => void;
  onDeleteFollowUp: (id: string) => void;
}

export function FollowUpTrackerCard({
  followUps,
  onUpdateFollowUp,
  onDeleteFollowUp,
}: FollowUpTrackerCardProps) {
  return (
    <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#172033]">
          Follow-Up Schedule &amp; Recorded Outcomes
        </h2>
        <p className="text-xs text-[#667085] mt-0.5">
          Track whether recommended actions led to a buyer response or payment receipt. Saved
          privately to your account.
        </p>
      </div>

      {followUps.length === 0 ? (
        <p className="text-sm text-[#667085] py-3">
          No follow-ups logged yet. Click &ldquo;Log / schedule follow-up&rdquo; on any buyer in
          the queue above to start tracking outcomes.
        </p>
      ) : (
        <div className="divide-y divide-[#E5EAF2]">
          {followUps.map((entry) => (
            <div
              key={entry.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                      entry.status === 'completed'
                        ? 'bg-[#ECFDF5] text-[#065F46]'
                        : 'bg-[#EFF6FF] text-[#142B52]'
                    }`}
                  >
                    {entry.status === 'completed' ? 'Completed' : 'Scheduled'}
                  </span>
                  <span className="font-bold text-[#172033]">{entry.buyerName}</span>
                  {entry.nextFollowUpDate && entry.status === 'scheduled' && (
                    <span className="text-xs text-[#667085]">
                      Next: {formatHumanDate(entry.nextFollowUpDate)}
                    </span>
                  )}
                  {entry.promisedDate && (
                    <span className="text-xs text-[#16A36A] font-medium">
                      Promised: {formatHumanDate(entry.promisedDate)}
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#172033]">{entry.actionTaken}</p>
                {entry.notes && <p className="text-xs text-[#667085]">{entry.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label={`Buyer response for ${entry.buyerName}`}
                  value={entry.buyerResponded}
                  onChange={(e) =>
                    onUpdateFollowUp(entry.id, {
                      buyerResponded: e.target.value as BuyerResponseState,
                    })
                  }
                  className="min-h-[36px] px-2.5 py-1 bg-white border border-[#E5EAF2] rounded-lg text-xs"
                >
                  <option value="pending">Response: Pending</option>
                  <option value="yes">Response: Yes</option>
                  <option value="no">Response: No</option>
                </select>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateFollowUp(entry.id, {
                      paymentReceived: !entry.paymentReceived,
                      status: !entry.paymentReceived ? 'completed' : entry.status,
                      completedAt: !entry.paymentReceived
                        ? new Date().toISOString()
                        : entry.completedAt,
                    })
                  }
                  className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                    entry.paymentReceived
                      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                      : 'bg-white text-[#667085] border-[#E5EAF2] hover:bg-[#F7F9FC]'
                  }`}
                >
                  {entry.paymentReceived ? 'Paid ✓' : 'Mark paid'}
                </button>

                {entry.status === 'scheduled' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFollowUp(entry.id, {
                        status: 'completed',
                        completedAt: new Date().toISOString(),
                      })
                    }
                    className="min-h-[36px] px-2.5 py-1 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-lg cursor-pointer"
                  >
                    Done
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDeleteFollowUp(entry.id)}
                  aria-label={`Delete follow-up for ${entry.buyerName}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#667085] hover:text-[#DC4444] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
