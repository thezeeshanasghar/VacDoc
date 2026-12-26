import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from './base.service';
import { HttpClient, HttpResponse } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { catchError, map, tap } from 'rxjs/operators';
// import { ApiResponse } from 'src/app/models/dose-response.model'; // Adjust the path as necessary
// src/app/models/dose-response.model.ts

export interface DoseDTO {
  Clinic: any;
  Id: number;
  Name: string;
}

export interface ApiResponse {
  data: any;
  ResponseData: DoseDTO[];
  IsSuccess: boolean;
  Message: string;
}

@Injectable({
  providedIn: 'root'
})
export class VaccineService extends BaseService {

  private readonly API_VACCINE = `${environment.BASE_URL}`
  private lastContentDisposition: string = null;
  
  constructor(
    protected http: HttpClient
  ) { super(http); }

  getVaccine(): Observable<any> {
    return this.http.get(this.API_VACCINE + 'vaccine', this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  getVaccinationById(id: string): Observable<any> {
    const url = `${this.API_VACCINE}child/${id}/schedule`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  updateVaccinationDate(data, max, min, gap): Observable<any> {
    //const url = `${this.API_VACCINE}schedule/Reschedule?ignoreMaxAgeRule=${max}false&ignoreMinAgeFromDOB=false&ignoreMinGapFromPreviousDose=false`;
    const url = `${this.API_VACCINE}schedule/Reschedule?ignoreMaxAgeRule=${max}&ignoreMinAgeFromDOB=${min}&ignoreMinGapFromPreviousDose=${gap}`;
    return this.http.put(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  getVaccineByVaccineId(id: string): Observable<any> {
    const url = `${this.API_VACCINE}schedule/${id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  getBrandsByVaccineId(vaccineId: number | string): Observable<any> {
    const url = `${this.API_VACCINE}vaccine/${vaccineId}/brands`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  fillUpChildVaccine(data): Observable<any> {
    const url = `${this.API_VACCINE}schedule/child-schedule`;
    return this.http.put(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

   AfterfillUpChildVaccine(data): Observable<any> {
    const url = `${this.API_VACCINE}schedule/after-injection`;
    return this.http.patch(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  AddChildSchedule(data): Observable<any> {
    const url = `${this.API_VACCINE}schedule/add-schedule`;
    return this.http.post(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  UnfillChildVaccine(data): Observable<any> {
    const url = `${this.API_VACCINE}schedule/child-schedule`;
    return this.http.put(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  // §6.3a: label-only correction of a given dose's batch/expiry/manufacturer (no stock movement).
  CorrectBatch(scheduleId: number, data): Observable<any> {
    const url = `${this.API_VACCINE}schedule/${scheduleId}/correct-batch`;
    return this.http.patch(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  DeleteVaccineByChildidDoseidDate(Childid: string, Doseid: string, date: String, paId?: number, doctorId?: number) {
    let url = `${this.API_VACCINE}schedule/${Childid}/${Doseid}/${date}`;
    const params: string[] = [];
    if (paId) params.push(`paId=${paId}`);
    if (doctorId) params.push(`doctorId=${doctorId}`);
    if (params.length) url += `?${params.join('&')}`;
    return this.http.delete(url, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }


  // getscheduleprint(id)
  // {
  //   const url = `${this.API_VACCINE}child/${id}/Download-Schedule-PDF`;
  //   return this.http.get(url, this.httpOptions).pipe(
  //     map(this.extractData),
  //     catchError(this.handleError)
  //   );
  // }

   getDosesForChild(childId: number, date: string, onlineClinicId: number, paId?: number, doctorId?: number): Observable<any> {
    let url = `${this.API_VACCINE}schedule/doses-for-child/${childId}/${onlineClinicId}?date=${date}`;
    if (paId) url += `&paId=${paId}`;
    if (doctorId) url += `&doctorId=${doctorId}`;
    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  // Ready-made WhatsApp / SMS reminder for a Vaccine.pk (Doctor 1) patient, written by the API.
  getAlertText(childId: number, date: string): Observable<any> {
    return this.http.get(`${this.API_VACCINE}AlertText/vaccine/${childId}?date=${date}`).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  // Persists "alert sent" status (Schedule.AlertSentAt) so the WhatsApp tick on the alert
  // pages survives reload/logout-login. Fire-and-forget from openWhatsApp() after the deep
  // link opens successfully.
  // channel: 'whatsapp' (default), 'sms' or 'call'. Email is stamped by the email endpoints.
  getAlertStatus(scheduleId: number): Observable<any> {
    const url = `${this.API_VACCINE}schedule/${scheduleId}/alert-status`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  markAlertSent(scheduleId: number, channel: string = 'whatsapp'): Observable<any> {
    const url = `${this.API_VACCINE}schedule/${scheduleId}/mark-alert-sent?channel=${channel}`;
    return this.http.post(url, {}).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  // Method to call the GenerateTravelPdf API.
  // includeFuture=false hides not-yet-given (future/due) doses.
  generateTravelPdf(childId: number, includeFuture: boolean = true): Observable<Blob> {
    return this.http.get(`${this.API_VACCINE}Child/Travel-PDF-Download-verify/${childId}?includeFuture=${includeFuture}`, {
      responseType: 'blob',
      observe: 'response'
    }).pipe(
      tap((response: HttpResponse<Blob>) => {
        // Store the Content-Disposition header for later use
        const contentDisposition = response.headers.get('Content-Disposition');
        if (contentDisposition) {
          this.lastContentDisposition = contentDisposition;
        }
      }),
      map(response => response.body)
    );
  }

   // includeFuture=false hides not-yet-given (future/due) doses.
   generateSpecialPdf(childId: number, includeFuture: boolean = true): Observable<Blob> {
    return this.http.get(`${this.API_VACCINE}Child/${childId}/CustomVerify?includeFuture=${includeFuture}`, {
      responseType: 'blob',
      observe: 'response'
    }).pipe(
      tap((response: HttpResponse<Blob>) => {
        const contentDisposition = response.headers.get('Content-Disposition');
        if (contentDisposition) {
          this.lastContentDisposition = contentDisposition;
        }
      }),
      map(response => response.body)
    );
  }

  // Landscape (Travel-styled) variant of the Custom schedule PDF.
  // includeFuture=false hides not-yet-given (future/due) doses.
  generateSpecialLandscapePdf(childId: number, includeFuture: boolean = true): Observable<Blob> {
    return this.http.get(`${this.API_VACCINE}Child/${childId}/CustomLandscapeVerify?includeFuture=${includeFuture}`, {
      responseType: 'blob',
      observe: 'response'
    }).pipe(
      tap((response: HttpResponse<Blob>) => {
        const contentDisposition = response.headers.get('Content-Disposition');
        if (contentDisposition) {
          this.lastContentDisposition = contentDisposition;
        }
      }),
      map(response => response.body)
    );
  }

  // Method to retrieve the last Content-Disposition header
  getLastContentDisposition(): string {
    return this.lastContentDisposition;
  }

  // Read-only: fetch all VaccineInfo (vaccine education content) entries.
  getVaccineInfos(): Observable<any> {
    const url = `${this.API_VACCINE}vaccineinfo`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }
}
