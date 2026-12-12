type IdentityProps = { code?: string | null; customer?: string | null };

export function orderCustomerLabel(
  code?: string | null,
  customer?: string | null,
) {
  return [code?.trim(), customer?.trim()].filter(Boolean).join(" · ") || "—";
}

export default function OrderCustomerIdentity({
  code,
  customer,
}: IdentityProps) {
  return (
    <span className="inline-grid min-w-0 gap-0.5 leading-5">
      <bdi className="text-sm font-semibold [overflow-wrap:anywhere]">
        {code?.trim() || "—"}
      </bdi>
      {customer?.trim() && (
        <bdi className="text-xs text-(--ui-muted-text) [overflow-wrap:anywhere]">
          {customer.trim()}
        </bdi>
      )}
    </span>
  );
}
