import { Component, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { today, parseDay } from 'src/app/shared/time';

/**
 * Batch/Lot picker bottom sheet (spec §6).
 * Server order pre-selected (FEFO, then Use first / smaller lot on same expiry) · expired batches blocked.
 * Presented via ModalController; returns { batchLot, expiry, overrideReason: null } on USE.
 */
@Component({
  selector: 'app-batch-picker',
  templateUrl: './batch-picker.component.html',
  styleUrls: ['./batch-picker.component.scss'],
})
export class BatchPickerComponent implements OnInit {
  @Input() brandName = '';
  @Input() lots: any[] = [];          // full lot objects: { BatchLot, Expiry, Quantity }
  @Input() selectedLot = '';          // currently chosen BatchLot string
  @Input() mode: 'give' | 'correct' = 'give';

  // One row per lot (BatchLot + expiry day): the same lot bought on several bills is one physical lot.
  rows: Array<{ key: string; batchLot: string; expiry: string; qty: number; expired: boolean; isFefo: boolean; useFirst: boolean; }> = [];
  chosen: string | null = null;   // row key

  constructor(
    private modalController: ModalController,
  ) {}

  ngOnInit() {
    const todayDay = today();
    // Lots arrive in the server's draw order (expiry → Use first → smaller lot → older).
    // First non-expired merged row = the default pick.
    const byKey: { [k: string]: any } = {};
    (this.lots || []).forEach(l => {
      const batchLot = l && l.BatchLot ? String(l.BatchLot).trim() : '';
      const expRaw = l && l.Expiry ? parseDay(l.Expiry) : null;
      const key = batchLot + '|' + (expRaw || '');
      const qty = (l && typeof l.Quantity === 'number') ? l.Quantity : 0;
      if (byKey[key]) {
        byKey[key].qty += qty;
        if (l && l.UseFirst) { byKey[key].useFirst = true; }
        return;
      }
      const row = {
        key,
        batchLot,
        expiry: expRaw ? this.fmtDay(expRaw) : '—',
        qty,
        expired: !!expRaw && expRaw <= todayDay,
        isFefo: false,
        useFirst: !!(l && l.UseFirst),
      };
      byKey[key] = row;
      this.rows.push(row);
    });
    const first = this.rows.find(r => !r.expired);
    if (first) { first.isFefo = true; }
    // Pre-select: current choice if valid & not expired, else the default pick.
    const current = this.rows.find(r => r.batchLot === this.selectedLot && !r.expired);
    this.chosen = current ? current.key : (first ? first.key : null);
  }

  private fmtDay(d: string): string {
    return d.substring(8, 10) + '-' + d.substring(5, 7) + '-' + d.substring(0, 4);
  }

  chosenRow(): any {
    return this.rows.find(r => r.key === this.chosen) || null;
  }

  title(): string {
    return (this.mode === 'correct' ? 'Correct batch — ' : 'Batch — ') + (this.brandName || 'brand');
  }

  select(row: any) {
    if (row.expired) { return; }
    this.chosen = row.key;
    this.confirm();   // one tap applies the batch — no reason, no second confirm
  }

  confirm() {
    const row = this.chosenRow();
    if (!row) { return; }
    this.dismissWith(row, null);
  }

  private dismissWith(row: any, overrideReason: string | null) {
    this.modalController.dismiss({
      batchLot: row.batchLot,
      expiry: row.expiry,
      overrideReason,
    }, 'use');
  }

  dismiss() { this.modalController.dismiss(null, 'cancel'); }
}
