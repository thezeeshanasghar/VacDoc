import { Injectable } from '@angular/core';
import { BaseService } from './base.service';
import { environment } from 'src/environments/environment';
import { HttpClient, HttpResponse, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, map } from 'rxjs/operators'

@Injectable({
  providedIn: 'root'
})
export class ChildService extends BaseService {
  add: any;
  checkIfMobileExist(MobileNumber: any) {
    throw new Error("Method not implemented.");
  }
  private readonly API_CHILD = `${environment.BASE_URL}`
  constructor(
    protected http: HttpClient
  ) { super(http); }

  getChild(Id: String, value): Observable<any> {
    const url = `${this.API_CHILD}doctor/${Id}/20/${value}/childs?searchKeyword=`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  getChildByClinic(Id: String , page: number): Observable<any> {
    const url = `${this.API_CHILD}child/clinic/${Id}/${page}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  getChildById(Id: String): Observable<any> {
    const url = `${this.API_CHILD}child/${Id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  // "Send app login": the message for the parent plus when it last went out. Holds a password: never log it.
  getAppLogin(id: any): Observable<any> {
    return this.http.get(`${this.API_CHILD}child/${id}/app-login`, this.httpOptions);
  }

  sendAppLoginEmail(id: any): Observable<any> {
    return this.http.post(`${this.API_CHILD}child/${id}/app-login/email`, {}, this.httpOptions);
  }

  appLoginWhatsAppOpened(id: any): Observable<any> {
    return this.http.post(`${this.API_CHILD}child/${id}/app-login/whatsapp`, {}, this.httpOptions);
  }

  addChild(data): Observable<any> {
    const url = `${this.API_CHILD}child`;
    return this.http.post(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  editChild(data): Observable<any> {
    const url = `${this.API_CHILD}child/`;
    return this.http.put(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  deleteChild(id: string, userType?: string, paId?: number, mode?: string): Observable<any> {
    let params = '';
    if (userType) { params += `?userType=${encodeURIComponent(userType)}`; }
    if (paId) { params += `${params ? '&' : '?'}paId=${paId}`; }
    if (mode) { params += `${params ? '&' : '?'}mode=${encodeURIComponent(mode)}`; }
    const url = `${this.API_CHILD}child/${id}${params}`;
    return this.http.delete(url, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  // What deleting this patient would leave behind (given doses, invoices, open assignments).
  getDeletePreview(id: string): Observable<any> {
    return this.http.get(`${this.API_CHILD}child/${id}/delete-preview`, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  getChildByUserSearch(docId , page, value): Observable<any> {
    const url = `${this.API_CHILD}doctor/${docId}/${page}/childs?searchKeyword=${encodeURIComponent(value)}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }
  toggleChildActiveStatus(childId: number): Observable<any> {
    const apiUrl = `${this.API_CHILD}child/${childId}/toggle-active`;
    return this.http.put<any>(apiUrl, {}, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  downloadPdf(childId: number, options: any): Observable<HttpResponse<Blob>> {
    const apiUrl = `${this.API_CHILD}Child/PIDVerify/${childId}`;
    return this.http.get(apiUrl, {
      responseType: 'blob',
      observe: 'response',
      headers: new HttpHeaders({
        'Accept': 'application/pdf'
      })
    });
  }

  downloadImmunizationCard(childId: number, type: 'front' | 'vaccine' | 'age'): Observable<HttpResponse<Blob>> {
    const endpoint = type === 'front'
      ? 'immunization-card-front'
      : type === 'vaccine'
      ? 'immunization-card-vaccine'
      : 'immunization-card-age';
    return this.http.get(`${this.API_CHILD}Child/${childId}/${endpoint}`, {
      responseType: 'blob',
      observe: 'response',
      headers: new HttpHeaders({ 'Accept': 'application/pdf' })
    });
  }

  getAgent(childId: number): Observable<any> {
    const url = `${this.API_CHILD}Child/agents/${childId}`;
    return this.http.get(url, this.httpOptions).pipe(
      map(this.extractData),
      catchError(this.handleError)
    );
  }

  moveChildClinic(childId: number, toClinicId: number): Observable<any> {
    const url = `${this.API_CHILD}Child/${childId}/move-clinic?toClinicId=${toClinicId}`;
    return this.http.post<any>(url, {}, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  updateChildClinicId(doctorId: number, childId: number, clinicId?: number): Observable<any> {
    let url = `${this.API_CHILD}Doctor/update-clinic-id?doctorId=${doctorId}&childId=${childId}`;
    if (clinicId && !isNaN(Number(clinicId))) {
      url += `&clinicId=${clinicId}`;
    }
    return this.http.patch<any>(url, {}, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }
}