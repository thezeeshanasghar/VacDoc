import { Injectable } from "@angular/core";
import { BaseService } from "./base.service";
import { environment } from "src/environments/environment";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { catchError, map } from "rxjs/operators";

@Injectable({
  providedIn: "root"
})
export class FollowupService extends BaseService {
  private readonly API_ALERT = `${environment.BASE_URL}`;

  constructor(protected http: HttpClient) {
    super(http);
  }

  getFollowupByChild(data): Observable<any> {
    const url = `${this.API_ALERT}child/followup`;
    return this.http
      .post(url, data, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  addFollowupByChild(data): Observable<any> {
    const url = `${this.API_ALERT}followup`;
    return this.http
      .post(url, data, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  getFollowupChild1(Id: number,date:string): Observable<any> {
    const url = `${this.API_ALERT}followup/doctor/${Id}?inputDate=${date}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  sendFollowupMails(Id: number): Observable<any> {
    const url = `${this.API_ALERT}FollowUp/followupmail/${Id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  sendEmailToAll(numOfDays: number, clinicID: number): Observable<any> {
    const url = `${this.API_ALERT
      }FollowUp/followup-alert/${numOfDays}/${clinicID}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }
  
  getFollowupChild(followupId: number, Id: number,date:string): Observable<any> {
    const url = `${this.API_ALERT}followup/alert/${followupId}/${Id}?inputDate=${date}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  // Correctly single-clinic-scoped fetch for the clinic filter (one call per accessible
  // clinic, merged client-side) — distinct from getFollowupChild1's doctor-wide endpoint.
  getFollowupsForClinic(clinicId: number, numOfDays: number, date: string, paId?: number, doctorId?: number): Observable<any> {
    let url = `${this.API_ALERT}FollowUp/clinic-alert/${numOfDays}/${clinicId}?inputDate=${date}`;
    if (paId) url += `&paId=${paId}`;
    if (doctorId) url += `&doctorId=${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  sendAlertMsgToAll(numOfDays: number, doctorId: number): Observable<any> {
    const url = `${
      this.API_ALERT
    }schedule/bulk-sms-alert/${numOfDays}/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }
  sendFollowupAlertMsgIndividual(Id: String): Observable<any> {
    const url = `${this.API_ALERT}followup/sms-alert/${Id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }
  updateFollowupById(id: number, data: any): Observable<any> {
    const url = `${this.API_ALERT}followup/${id}`;
    return this.http
      .put(url, data, this.httpOptions)
      .pipe(catchError(this.handleError));
  }  
  deleteFollowupById(id: number): Observable<any> {
    const url = `${this.API_ALERT}followup/${id}`;
    return this.http
      .delete(url, this.httpOptions)
      .pipe(catchError(this.handleError));
  }  
  getFollowupAlertStatus(followUpId: number): Observable<any> {
    const url = `${this.API_ALERT}FollowUp/${followUpId}/alert-status`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  // Persists "alert sent" (FollowUp.AlertSentAt) so the tick badge survives
  // reload/logout-login. Fire-and-forget after the WhatsApp deep link opens.
  // channel: 'whatsapp' (default), 'sms' or 'call'.
  // Ready-made WhatsApp / SMS reminder for a Vaccine.pk (Doctor 1) patient, written by the API.
  getFollowupAlertText(followUpId: number): Observable<any> {
    return this.http.get(`${this.API_ALERT}AlertText/followup/${followUpId}`).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  markFollowupAlertSent(followUpId: number, channel: string = 'whatsapp'): Observable<any> {
    const url = `${this.API_ALERT}FollowUp/${followUpId}/mark-alert-sent?channel=${channel}`;
    return this.http.post(url, {}).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  downloadFollowUpPdf(childId: number): Observable<Blob> {
    const url = `${this.API_ALERT}FollowUp/Follow-Up-PDF?childId=${childId}`;
    return this.http.get(url, { responseType: 'blob' }).pipe(
        catchError(this.handleError)
    );
  }
}
