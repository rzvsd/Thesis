// What app.alert_ledger.delivery_state says about one alert. The inbox row is written in every case.
//   sent            - at least one message was delivered and none failed
//   partial_failure - some were delivered, some failed
//   failed          - every message we tried failed
//   not_sent        - nothing was tried: no device to send to, or sending is switched off
// The values must match the check constraint alert_ledger_delivery_state_check.
export type DeliveryState = "sent" | "partial_failure" | "failed" | "not_sent";

// Counts are per alert. An alert that also goes out by email passes the sum of push and email.
export function deliveryStateFor(counts: { delivered: number; failed: number }): DeliveryState {
  if (counts.failed > 0) return counts.delivered > 0 ? "partial_failure" : "failed";
  return counts.delivered > 0 ? "sent" : "not_sent";
}
