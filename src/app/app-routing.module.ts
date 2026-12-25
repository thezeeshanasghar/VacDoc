import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { AuthGuard } from './guards/auth.guard';

const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { 
    path: 'login', 
    loadChildren: () => import('./public/login/login.module').then(m => m.LoginPageModule)
  },
  {
    path: 'loginpa',
    loadChildren: () => import('./public/loginpa/loginpa.module').then(m => m.LoginPAPageModule)
  },
  { 
    path: 'signup', 
    loadChildren: () => import('./public/signup/signup.module').then(m => m.SignupPageModule)
  },
  {
    path: 'delete-account',
    loadChildren: () => import('./public/delete-account/delete-account.module').then(m => m.DeleteAccountPageModule)
  },
  { 
    path: 'forget', 
    loadChildren: () => import('./public/forget/forget.module').then(m => m.ForgetPageModule)
  },
  {
    path: 'members',
    canActivate: [AuthGuard],
    loadChildren: () => import('./members/members.module').then(m => m.MembersPageModule)
  },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
