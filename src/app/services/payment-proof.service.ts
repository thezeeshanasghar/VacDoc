import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BaseService } from './base.service';
import { environment } from 'src/environments/environment';

// Online payment screenshots + daily Online match (ONLINE_PAYMENT_PROOF_SPEC.md).
// Every route needs the login token; the auth interceptor adds it. Doctor and PA come from the token.
@Injectable({ providedIn: 'root' })
export class PaymentProofService extends BaseService {
  private readonly API = `${environment.BASE_URL}`;

  constructor(protected http: HttpClient) { super(http); }

  // PA: upload the picture for an Online visit (dose ids) or a direct sale (bill number).
  upload(blob: Blob, scheduleIds: number[], saleBillNo?: string): Observable<any> {
    const fd = new FormData();
    fd.append('image', blob, 'payment.jpg');
    if (scheduleIds && scheduleIds.length) { fd.append('scheduleIds', scheduleIds.join(',')); }
    if (saleBillNo) { fd.append('saleBillNo', saleBillNo); }
    return this.http.post(`${this.API}PaymentProof`, fd).pipe(catchError(this.handleError));
  }

  // PA: Online payments that need a photo, plus last 7 days with one.
  mine(): Observable<any> {
    return this.http.get(`${this.API}PaymentProof/mine`).pipe(catchError(this.handleError));
  }

  // Doctor: proof status per invoice and per direct-sale bill.
  status(): Observable<any> {
    return this.http.get(`${this.API}PaymentProof/status`).pipe(catchError(this.handleError));
  }

  // Doctor or uploading PA: the picture as a blob (never an <img src> to the API: the token is a header).
  image(proofId: string): Observable<Blob> {
    return this.http.get(`${this.API}PaymentProof/${proofId}/image`, { responseType: 'blob' });
  }

  // Doctor: reject the screenshot and ask the PA for a new one. The payment is unchanged.
  askNewPhoto(proofId: string, note: string): Observable<any> {
    return this.http.patch(`${this.API}PaymentProof/${proofId}/new-photo`, { Note: note || null }).pipe(catchError(this.handleError));
  }

  // Doctor: daily Online match.
  getMatch(): Observable<any> {
    return this.http.get(`${this.API}OnlineMatch`).pipe(catchError(this.handleError));
  }

  saveMatch(day: string, bankAmount: number, reason: string): Observable<any> {
    return this.http.post(`${this.API}OnlineMatch`, { Day: day, BankAmount: bankAmount, Reason: reason }).pipe(catchError(this.handleError));
  }
}

// Shrink a camera or gallery picture to a JPEG of at most ~180 KB (longest side 1600 px), like the pharmacy app.
export function shrinkImage(file: Blob): Promise<Blob> {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      const max = 1600;
      if (w > max || h > max) {
        const k = max / Math.max(w, h);
        w = Math.round(w * k); h = Math.round(h * k);
      }
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject('Could not read the picture.'); return; }
      const draw = function (cw: number, ch: number) {
        canvas.width = cw; canvas.height = ch;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
      };
      draw(w, h);
      const qualities = [0.8, 0.7, 0.6, 0.5, 0.4];
      const tryAt = function (i: number) {
        canvas.toBlob(function (b) {
          if (!b) { reject('Could not read the picture.'); return; }
          if (b.size <= 180 * 1024) { resolve(b); return; }
          if (i < qualities.length - 1) { tryAt(i + 1); return; }
          if (w > 800) { w = Math.round(w * 0.7); h = Math.round(h * 0.7); draw(w, h); tryAt(2); return; }
          if (b.size <= 290 * 1024) { resolve(b); return; }
          reject('The picture is too large. Please take it again.');
        }, 'image/jpeg', qualities[i]);
      };
      tryAt(0);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject('This file is not a picture.'); };
    img.src = url;
  });
}
