import type { CapacityTier, MasterPricingConfig } from 'pricing';

export interface CustomBuilderSelection {
  capacityTier: CapacityTier;
  petugasCount: number;
  extraHours: number;
  akrilik: boolean;
  gladi: boolean;
  supervisor: boolean;
}

export interface CustomBuilderLine {
  label: string;
  amount: number;
}

export interface CustomBuilderResult {
  total: number;
  lines: CustomBuilderLine[];
}

export function calculateCustomBuilderTotal(
  config: MasterPricingConfig,
  selection: CustomBuilderSelection,
): CustomBuilderResult {
  const rates = config.serviceRates;
  const basePrice = rates.capacityPrices[selection.capacityTier] ?? 0;
  const petugasCount = Math.max(0, Math.min(8, Math.round(selection.petugasCount)));
  const extraHours = petugasCount > 0 ? Math.max(0, Math.min(6, Math.round(selection.extraHours))) : 0;

  const lines: CustomBuilderLine[] = [
    { label: `Undangan digital (${selection.capacityTier} tamu)`, amount: basePrice },
  ];

  if (petugasCount > 0) {
    lines.push({
      label: `Petugas pemindai (${petugasCount} orang)`,
      amount: petugasCount * rates.petugasUnit,
    });
  }

  if (petugasCount > 0 && extraHours > 0) {
    lines.push({
      label: `Jam tambahan (${extraHours} jam × ${petugasCount} petugas)`,
      amount: petugasCount * extraHours * rates.petugasExtraHour,
    });
  }

  if (selection.akrilik) {
    lines.push({ label: 'Stand akrilik QRIS', amount: rates.akrilik });
  }

  if (selection.gladi) {
    lines.push({ label: 'Gladi sehari sebelumnya', amount: rates.gladi });
  }

  if (selection.supervisor) {
    lines.push({ label: 'Supervisor lapangan', amount: rates.supervisor });
  }

  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  return { total, lines };
}
