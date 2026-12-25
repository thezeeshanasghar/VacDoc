import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage';
import { environment } from 'src/environments/environment';
import { buildRows } from 'src/app/shared/pa-tabs';
import { PaService } from './pa.service';
import { StockService } from './stock.service';

/** The PA's To do count for the header badge and the dashboard card: the same rows as the Assignments page. */
@Injectable({ providedIn: 'root' })
export class PaTodoCountService {
  constructor(private paService: PaService, private stockService: StockService, private storage: Storage) {}

  /** null when the assignments could not be read, so a failed call never shows as "nothing to do". */
  async get(): Promise<number> {
    const user = await this.storage.get(environment.USER);
    if (!user || !user.PAId) { return null; }
    const stamp = await this.storage.get(environment.SECURITY_STAMP);
    const paId = Number(user.PAId);
    try {
      const [asg, recon, sales] = await Promise.all([
        this.paService.getAssignments(paId, user.Id ? Number(user.Id) : undefined, stamp).toPromise(),
        this.paService.getMyReconciliation(paId).toPromise(),
        this.stockService.getPendingDirectSalesForPa(paId).toPromise(),
      ]);
      if (!asg || !asg.IsSuccess) { return null; }
      return buildRows({
        assignments: asg.ResponseData || [],
        recon: (recon && recon.IsSuccess && recon.ResponseData && recon.ResponseData.Rows) || [],
        pendingSales: (sales && sales.IsSuccess && sales.ResponseData) || [],
        doneSales: [],
      }, paId).filter(r => r.tab === 'todo').length;
    } catch (e) { return null; }
  }
}
