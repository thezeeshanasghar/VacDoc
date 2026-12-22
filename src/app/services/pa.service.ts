import { Injectable } from "@angular/core";
import { BaseService } from "./base.service";
import { environment } from "src/environments/environment";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { catchError, map } from "rxjs/operators";

@Injectable({
  providedIn: "root"
})
export class PaService extends BaseService {
  private readonly API_PA = `${environment.BASE_URL}`;

  constructor(protected http: HttpClient) {
    super(http);
  } 

  signUpPersonalAssistant(data: any): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/signup`;
    return this.http.post(url, data, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error in signUpPersonalAssistant:', error);
        throw error;
      })
    );
  }

//   getPa(Id: string): Observable<any> {
//     const url = `${this.API_SCHEDULE}PersonalAssistant/${Id}`;
//     return this.http.get(url, this.httpOptions).pipe(
//       map(this.extractData),
//       catchError(this.handleError)
//     );
//   }
  getPa(id: string): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/${id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error in getPa:', error);
        throw error;
      })
    );
  }

  getPaaccess(id: string): Observable<any> {
    const url = `${this.API_PA}PAAccess/doctor/${id}`;
    return this.http.get(url, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error in getPa:', error);
        throw error;
      })
    );
  }

  getPaAll(): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant`;
    return this.http.get(url, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error in getPa:', error);
        throw error;
      })
    );
  }

  addPAAccess(data: any): Observable<any> {
    const url = `${this.API_PA}PAAccess`;
    return this.http.post(url, data, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error in addPAAccess:', error);
        throw error;
      })
    );
  }

  editPa(id: any, data: any): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/${id}`;
    return this.http.put(url, data, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  getPaClinics(Id: number): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/clinics/${Id}`;
    return this.http.get<any>(url);
  }

  // getPaByDoctorId(id: string): Observable<any> {
  //   const url = `${this.API_SCHEDULE}PersonalAssistant/by-doctor/${id}`;
  //   return this.http.get(url, this.httpOptions).pipe(
  //     map((response: any) => response),
  //     catchError((error) => {
  //       console.error('Error in getPa:', error);
  //       throw error;
  //     })
  //   );
  // }
  getPAsByDoctorId(doctorId: string): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/doctor/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error fetching PAs by Doctor ID:', error);
        throw error;
      })
    );
  }

  deleteAccess(accessId: number): Observable<any> {
    const url = `${this.API_PA}PAAccess/${accessId}`;
    return this.http.delete(url, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }
 
   deletePA(Id: number): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/${Id}`;
    return this.http.delete(url, this.httpOptions)
      .pipe(
        catchError(this.handleError)
      );
  }

  // MobileNumber is optional: the PA self-profile screen omits it (the number is
  // locked), and the backend no longer writes it regardless.
  updatePaProfile(paId: number, data: { Name: string; Email: string; MobileNumber?: string; ProfileImage?: string }): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/${paId}/profile`;
    return this.http.put(url, data, this.httpOptions).pipe(catchError(this.handleError));
  }

  togglePaActive(paId: number): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/${paId}/toggle-active`;
    return this.http.put(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  togglePaVerify(paId: number): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/${paId}/toggle-verify`;
    return this.http.put(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  updatePaClinicOnlineStatus(paAccessId: number, isOnline: boolean): Observable<any> {
    const url = `${this.API_PA}PAAccess/${paAccessId}/isonline`;
    return this.http.put(url, isOnline, this.httpOptions).pipe(
      map((response: any) => response),
      catchError((error) => {
        console.error('Error in updatePaClinicOnlineStatus:', error);
        throw error;
      })
    );
  }

  getPaPermissions(paId: number): Observable<any> {
    const url = `${this.API_PA}PaPermission/${paId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  updatePaPermissions(paId: number, data: any): Observable<any> {
    const url = `${this.API_PA}PaPermission/${paId}`;
    return this.http.put(url, data, this.httpOptions).pipe(catchError(this.handleError));
  }

  getAuditLog(doctorId: number, paId?: number, page: number = 1, pageSize: number = 50): Observable<any> {
    let url = `${this.API_PA}PaActivityLog/doctor/${doctorId}?page=${page}&pageSize=${pageSize}`;
    if (paId != null) { url += `&paId=${paId}`; }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  addAuditLog(log: any): Observable<any> {
    const url = `${this.API_PA}PaActivityLog`;
    return this.http.post(url, log, this.httpOptions).pipe(catchError(this.handleError));
  }

  getAssignments(paId: number, callerUserId?: number, securityStamp?: string): Observable<any> {
    let url = `${this.API_PA}PAAssignment/pa/${paId}`;
    const params: string[] = [];
    if (callerUserId) { params.push(`userId=${callerUserId}`); }
    if (securityStamp) { params.push(`securityStamp=${encodeURIComponent(securityStamp)}`); }
    if (params.length) { url += '?' + params.join('&'); }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  deleteAssignment(assignmentId: number, doctorId: number, mode: 'UnassignOnly' | 'FullReset' = 'UnassignOnly', reason: string = '', allowRecordReverse: boolean = false): Observable<any> {
    let url = `${this.API_PA}PAAssignment/${assignmentId}?doctorId=${doctorId}&mode=${mode}`;
    if (reason) { url += `&reason=${encodeURIComponent(reason)}`; }
    if (allowRecordReverse) { url += `&allowRecordReverse=true`; }
    return this.http.delete(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor takes a given-but-unpaid visit back from the PA and handles the payment personally.
  takeBackAssignment(assignmentId: number, reason: string, callerUserId?: number, securityStamp?: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/take-back`;
    const body: any = { Reason: reason };
    if (callerUserId) { body.CallerUserId = callerUserId; }
    if (securityStamp) { body.SecurityStamp = securityStamp; }
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor approves a no-money (no invoice, no brand, no fee, OHF) PA entry. Server re-checks from the DB.
  approveRecord(assignmentId: number, callerUserId?: number, securityStamp?: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/approve-record`;
    const body: any = {};
    if (callerUserId) { body.CallerUserId = callerUserId; }
    if (securityStamp) { body.SecurityStamp = securityStamp; }
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Audit trail of one assignment (log entries + events rebuilt from record timestamps).
  getAssignmentHistory(assignmentId: number, requestingManagerId?: number | null): Observable<any> {
    let url = `${this.API_PA}PAAssignment/${assignmentId}/history`;
    if (requestingManagerId) { url += `?requestingManagerId=${requestingManagerId}`; }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  completeAssignment(assignmentId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/complete`;
    return this.http.post(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  // PA Daily Route (spec v3.1)
  completeVisit(assignmentId: number, callerUserId: number, securityStamp: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/visit-complete`;
    return this.http.patch(url, { CallerUserId: callerUserId, SecurityStamp: securityStamp }, this.httpOptions).pipe(catchError(this.handleError));
  }

  getRoute(doctorId: number, date: string, callerUserId?: number, securityStamp?: string, requestingManagerId?: number): Observable<any> {
    let url = `${this.API_PA}PAAssignment/route/${doctorId}?date=${date}`;
    if (requestingManagerId) { url += `&requestingManagerId=${requestingManagerId}`; }
    if (callerUserId) { url += `&callerUserId=${callerUserId}&securityStamp=${encodeURIComponent(securityStamp || '')}`; }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  editVisit(assignmentId: number, body: any): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/visit`;
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  moveVisit(assignmentId: number, body: any): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/visit-order`;
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  reopenVisit(assignmentId: number, body: any): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/visit-reopen`;
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  createAssignment(data: any, callerUserId?: number, securityStamp?: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment`;
    const body = { ...data, CallerUserId: callerUserId, SecurityStamp: securityStamp };
    return this.http.post(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  getPAsForClinic(clinicId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/clinic/${clinicId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  getPAsForDoctor(doctorId: number): Observable<any> {
    const url = `${this.API_PA}PersonalAssistant/doctor/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // PA cancels also send ReasonCode (CANT_REACH | NOT_AVAILABLE | OTHER) and the login stamp (PA_CANCEL_REDESIGN_SPEC.md §3.1).
  cancelAssignment(assignmentId: number, callerType: 'DOCTOR' | 'PA', callerId: number, reason: string = '',
                   reasonCode?: string, callerUserId?: number, securityStamp?: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/cancel`;
    const body: any = { CallerType: callerType, CallerId: callerId, Reason: reason };
    if (reasonCode) { body.ReasonCode = reasonCode; }
    if (callerUserId) { body.CallerUserId = callerUserId; }
    if (securityStamp) { body.SecurityStamp = securityStamp; }
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  // PA moves their own visit because the family asked for another day (spec §3.2). newDate = 'yyyy-MM-dd'.
  paMoveVisit(assignmentId: number, newDate: string, callerUserId: number, securityStamp: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/pa-move`;
    return this.http.patch(url, { NewDate: newDate, CallerUserId: callerUserId, SecurityStamp: securityStamp }, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor's Needs-you panel: visits a PA cancelled that nobody has picked up yet (spec §3.3).
  getPaCancelledPickups(doctorId: number, callerUserId: number, securityStamp: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/pa-cancelled/${doctorId}?callerUserId=${callerUserId}&securityStamp=${encodeURIComponent(securityStamp || '')}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor taps "No visit needed" on a PA-cancelled visit (spec §3.4).
  closeFollowUp(assignmentId: number, doctorId: number, callerUserId: number, securityStamp: string): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/follow-up-closed`;
    return this.http.patch(url, { DoctorId: doctorId, CallerUserId: callerUserId, SecurityStamp: securityStamp }, this.httpOptions).pipe(catchError(this.handleError));
  }

  requestRefusal(assignmentId: number, paId: number, reason: string = ''): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/request-refusal`;
    return this.http.post(url, { CallerType: 'PA', CallerId: paId, Reason: reason }, this.httpOptions).pipe(catchError(this.handleError));
  }

  getPendingRefusals(doctorId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/pending-refusals/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  approveRefusal(assignmentId: number, doctorId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/approve-refusal?doctorId=${doctorId}`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  rejectRefusal(assignmentId: number, doctorId: number, notes: string = ''): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/reject-refusal`;
    return this.http.patch(url, { DoctorId: doctorId, Notes: notes }, this.httpOptions).pipe(catchError(this.handleError));
  }

  getRefusalFlag(childId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/refusal-flag/${childId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // extra: optional Notes and visit fields (IsScheduledVisit, WindowStart, WindowMinutes, Area).
  // Leave it out and the server carries the old assignment's visit unchanged.
  reassignAssignment(assignmentId: number, newPaId: number, targetDate?: string | null, requestingManagerId?: number | null, callerUserId?: number, securityStamp?: string, reason?: string, extra?: any): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/reassign`;
    const body: any = Object.assign({}, extra || {}, { NewPaId: newPaId });
    if (reason) { body.Reason = reason; }
    if (targetDate) { body.TargetDate = targetDate; }
    if (requestingManagerId) { body.RequestingManagerId = requestingManagerId; }
    if (callerUserId) { body.CallerUserId = callerUserId; }
    if (securityStamp) { body.SecurityStamp = securityStamp; }
    return this.http.patch(url, body, this.httpOptions).pipe(catchError(this.handleError));
  }

  getActiveAssignmentsForDoctor(doctorId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/active/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  setAssignmentTargetDate(assignmentId: number, doctorId: number, targetDate: string | null): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/target-date`;
    return this.http.patch(url, { DoctorId: doctorId, TargetDate: targetDate }, this.httpOptions).pipe(catchError(this.handleError));
  }

  getAssignmentsForDoctor(doctorId: number, clinicId?: number, paId?: number, status?: string, fromDate?: string, toDate?: string, requestingManagerId?: number): Observable<any> {
    let url = `${this.API_PA}PAAssignment/doctor/${doctorId}`;
    const params: string[] = [];
    if (clinicId) { params.push(`clinicId=${clinicId}`); }
    if (paId) { params.push(`paId=${paId}`); }
    if (status) { params.push(`status=${status}`); }
    if (fromDate) { params.push(`fromDate=${fromDate}`); }
    if (toDate) { params.push(`toDate=${toDate}`); }
    if (requestingManagerId) { params.push(`requestingManagerId=${requestingManagerId}`); }
    if (params.length) { url += '?' + params.join('&'); }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  getDailySummary(doctorId: number, date?: string): Observable<any> {
    let url = `${this.API_PA}PaCashHandover/daily-summary/${doctorId}`;
    if (date) { url += `?date=${date}`; }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  confirmHandover(handoverId: number, doctorId: number, counted?: number): Observable<any> {
    let url = `${this.API_PA}PaCashHandover/${handoverId}/confirm?doctorId=${doctorId}`;
    if (counted !== undefined && counted !== null) { url += `&counted=${counted}`; }
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  rejectHandover(handoverId: number, note: string, doctorId: number): Observable<any> {
    const url = `${this.API_PA}PaCashHandover/${handoverId}/reject`;
    return this.http.patch(url, { RejectionNote: note, DoctorId: doctorId }, this.httpOptions).pipe(catchError(this.handleError));
  }

  getOutstanding(doctorId: number): Observable<any> {
    const url = `${this.API_PA}PaCashHandover/outstanding/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  verifyPayment(scheduleId: number, doctorId: number): Observable<any> {
    const url = `${this.API_PA}Schedule/${scheduleId}/verify-payment?doctorId=${doctorId}`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  getPaymentReconciliation(doctorId: number, clinicId?: number, paId?: number, fromDate?: string, toDate?: string, dateBasis?: string): Observable<any> {
    let url = `${this.API_PA}PaCashHandover/reconciliation/${doctorId}`;
    const params: string[] = [];
    if (clinicId) { params.push(`clinicId=${clinicId}`); }
    if (paId) { params.push(`paId=${paId}`); }
    if (fromDate) { params.push(`fromDate=${fromDate}`); }
    if (toDate) { params.push(`toDate=${toDate}`); }
    if (dateBasis) { params.push(`dateBasis=${dateBasis}`); }
    if (params.length) { url += '?' + params.join('&'); }
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  getMyReconciliation(paId: number, clinicId?: number): Observable<any> {
    let url = `${this.API_PA}PaCashHandover/my-reconciliation/${paId}`;
    if (clinicId) url += `?clinicId=${clinicId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  adjustPayable(paId: number, doctorId: number, clinicId: number, amount: number, reason: string): Observable<any> {
    const url = `${this.API_PA}PaCashHandover/adjust`;
    return this.http.post(url, { PaId: paId, DoctorId: doctorId, ClinicId: clinicId, Amount: amount, Reason: reason }, this.httpOptions).pipe(catchError(this.handleError));
  }

  getPendingReversals(doctorId: number): Observable<any> {
    const url = `${this.API_PA}PaActivityLog/pending-reversals/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  approveReversal(logId: number): Observable<any> {
    const url = `${this.API_PA}PaActivityLog/${logId}/approve-reversal`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  rejectReversal(logId: number): Observable<any> {
    const url = `${this.API_PA}PaActivityLog/${logId}/reject-reversal`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor cancels the payment of a deleted patient; the PA stops owing it.
  cancelDeletedPatientPayment(invoiceId: number, doctorId: number): Observable<any> {
    return this.http.patch(`${environment.BASE_URL}PaCashHandover/invoice/${invoiceId}/cancel-deleted-patient?doctorId=${doctorId}`, {}, this.httpOptions);
  }

  confirmInvoice(invoiceSubmissionId: number, doctorId: number, callerUserId?: number, securityStamp?: string, bankAmount?: number): Observable<any> {
    const params = new URLSearchParams({ doctorId: String(doctorId) });
    if (callerUserId) { params.set('callerUserId', String(callerUserId)); }
    if (securityStamp) { params.set('securityStamp', securityStamp); }
    if (bankAmount !== undefined && bankAmount !== null) { params.set('bankAmount', String(bankAmount)); }
    const url = `${this.API_PA}Schedule/confirm-invoice/${invoiceSubmissionId}?${params.toString()}`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  // --- Invoice Amendment endpoints ---
  // Returns all pending (unresolved) amendments for doctor's reconciliation page
  getPendingAmendments(doctorId: number): Observable<any> {
    const url = `${this.API_PA}InvoiceAmendment/pending/${doctorId}`;
    return this.http.get(url, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor approves amendment: ungive → payable drops to 0; edit → payable becomes NewAmount
  approveAmendment(amendmentId: number, doctorId: number): Observable<any> {
    const url = `${this.API_PA}InvoiceAmendment/${amendmentId}/approve?doctorId=${doctorId}`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

  // Doctor rejects amendment: PA payable stays at OldAmount regardless of ungive/edit
  rejectAmendment(amendmentId: number, doctorId: number, notes?: string): Observable<any> {
    const url = `${this.API_PA}InvoiceAmendment/${amendmentId}/reject?doctorId=${doctorId}`;
    return this.http.patch(url, { Notes: notes || '' }, this.httpOptions).pipe(catchError(this.handleError));
  }

  // PA marks assignment done (payment collected) → transitions to PendingHandover
  markAssignmentDone(assignmentId: number, paId: number): Observable<any> {
    const url = `${this.API_PA}PAAssignment/${assignmentId}/mark-done?paId=${paId}`;
    return this.http.patch(url, {}, this.httpOptions).pipe(catchError(this.handleError));
  }

//   putDoctorSchedule(data): Observable<any> {
//     const url = `${this.API_SCHEDULE}doctorschedule`;
//     return this.http
//       .put(url, data, this.httpOptions)
//       .pipe(catchError(this.handleError));
//   }
}
