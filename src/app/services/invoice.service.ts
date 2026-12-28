import { Injectable } from "@angular/core";
import { BaseService } from "./base.service"; // Assuming you have a base service like in the FollowupService
import { environment } from "src/environments/environment";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { catchError, map } from "rxjs/operators";

@Injectable({
  providedIn: "root"
})
export class InvoiceService extends BaseService {
  private readonly API_INVOICE = `${environment.BASE_URL}`;

  constructor(protected http: HttpClient) {
    super(http);
  }

  CreateInvoice(invoiceDTO: { amount: any; childId: any; }): Observable<any> {
    const url = `${this.API_INVOICE}Invoice`;
    return this.http
      .post(url,invoiceDTO, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  getInvoiceById(invoiceId: string): Observable<any> {
    const url = `${this.API_INVOICE}invoice/${invoiceId}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  getInvoiceId(doseId: string, childId: string): Observable<any> {
    const url = `${this.API_INVOICE}Child/invoice-id?doseId=${doseId}&childId=${childId}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

   getAmount(Id: string, doseId: string, childId: string, clinicId?: any): Observable<any> {
    let url = `${this.API_INVOICE}Child/schedule-amount?id=${Id}&doseId=${doseId}&childId=${childId}`;
    if (clinicId) { url += `&clinicId=${clinicId}`; }
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

getInvoiceTotal(childId: number, scheduleDate: string): Observable<any> {
    const url = `${this.API_INVOICE}Child/invoice-total?childId=${childId}&scheduleDate=${scheduleDate}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // ChildId+date scoped, same pattern as getInvoiceTotal — reads THIS visit's saved
  // consultation fee instead of getFee()'s legacy Fee-table lookup, which is keyed by
  // whatever InvoiceId getInvoiceId() resolves to (unscoped by date, can be a past visit).
  // Without invoiceSubmissionId the server answers by day (old invoices that no dose points to).
  getConsultationFeeForVisit(childId: number, scheduleDate: string, invoiceSubmissionId?: number): Observable<any> {
    const url = `${this.API_INVOICE}Child/consultation-fee-for-visit?childId=${childId}&scheduleDate=${scheduleDate}`
      + (invoiceSubmissionId ? `&invoiceSubmissionId=${invoiceSubmissionId}` : '');
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Primary-key lookup via Schedule.InvoiceSubmissionId — no date matching.
  getInvoiceTotalById(invoiceSubmissionId: number): Observable<any> {
    const url = `${this.API_INVOICE}Child/invoice-total-by-id?invoiceSubmissionId=${invoiceSubmissionId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

getFee(Id: string): Observable<any> {
    const url = `${this.API_INVOICE}Child/consultation-fee/${Id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  updateInvoiceAmount(invoiceId: string, amount: number): Observable<any> {
    const url = `${this.API_INVOICE}/${invoiceId}/Amount`;
    const body = { amount };
    return this.http.put(url, body, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  // updateInvoice(invoiceId: string, data): Observable<any> {
  //   const url = `${this.API_INVOICE}invoice/${invoiceId}`;
  //   return this.http.put(url, data, this.httpOptions).pipe(
  //     catchError(this.handleError)
  //   );
  // }

  // deleteInvoice(invoiceId: string): Observable<any> {
  //   const url = `${this.API_INVOICE}invoice/${invoiceId}`;
  //   return this.http.delete(url, this.httpOptions).pipe(
  //     catchError(this.handleError)
  //   );
  // }
}
