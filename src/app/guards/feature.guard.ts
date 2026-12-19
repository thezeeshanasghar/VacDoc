import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, UrlTree } from '@angular/router';
import { FeatureAccessService } from '../services/feature-access.service';

// Stops a flag-gated page from opening by URL or bookmark when the doctor's VacAdmin flag is
// off. Route usage: { canActivate: [FeatureGuard], data: { feature: 'financial' } }.
@Injectable({
  providedIn: 'root'
})
export class FeatureGuard implements CanActivate {
  constructor(
    private access: FeatureAccessService,
    private router: Router,
  ) { }

  async canActivate(route: ActivatedRouteSnapshot): Promise<boolean | UrlTree> {
    const feature = route.data && route.data.feature;
    if (!feature) { return true; }
    if (await this.access.allows(feature)) { return true; }
    return this.router.parseUrl('/members/dashboard');
  }
}
