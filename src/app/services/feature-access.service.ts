import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage';
import { environment } from 'src/environments/environment';
import { DoctorService } from './doctor.service';

// Doctor feature flags ticked in VacAdmin. One rule used by both the side menu and the
// FeatureGuard, so a menu item and its page can never disagree. A PA or manager never gets
// a feature their doctor does not have. Spec: ROUTE_GUARDS_SPEC.md (workspace root).
export type DoctorFeature =
  'analytics' | 'assistant' | 'manager' | 'financial' | 'agent' |
  'coldChain' | 'inventory' | 'ownEmail' | 'ownWebsite';

@Injectable({
  providedIn: 'root'
})
export class FeatureAccessService {
  private profileId: any = null;
  private profile: Promise<any> = null;

  constructor(
    private storage: Storage,
    private doctorService: DoctorService,
  ) { }

  static doctorAllows(doctor: any, feature: DoctorFeature): boolean {
    if (!doctor) { return false; }
    switch (feature) {
      case 'analytics': return doctor.AllowAnalytics === true;
      case 'assistant': return doctor.AllowAssistant === true;
      case 'manager': return doctor.AllowManager === true;
      case 'financial': return doctor.AllowFinancial === true;
      case 'agent': return doctor.AllowAgent === true;
      case 'coldChain': return doctor.AllowColdChain === true;
      case 'inventory': return doctor.AllowInventory !== false;
      case 'ownEmail': return doctor.AllowOwnEmail === true;
      case 'ownWebsite': return doctor.AllowOwnWebsite === true;
    }
    return false;
  }

  // Flag changes in VacAdmin apply after the next sign-in or page reload.
  async allows(feature: DoctorFeature): Promise<boolean> {
    const doctorId = await this.storage.get(environment.DOCTOR_Id);
    if (!doctorId) { return false; }
    if (!this.profile || this.profileId !== doctorId) {
      this.profileId = doctorId;
      this.profile = this.doctorService.getDoctorProfile(doctorId).toPromise()
        .then(res => (res && res.IsSuccess) ? res.ResponseData : null);
    }
    let doctor = null;
    try {
      doctor = await this.profile;
    } catch (e) {
      doctor = null;
    }
    if (!doctor) {
      // Do not keep a failed load: try again on the next navigation.
      this.profile = null;
      return false;
    }
    return FeatureAccessService.doctorAllows(doctor, feature);
  }

  reset() {
    this.profileId = null;
    this.profile = null;
  }
}
