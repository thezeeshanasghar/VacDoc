import { Component, OnInit } from '@angular/core';
import { CityService } from 'src/app/services/city.service';
import { ChildService } from 'src/app/services/child.service';
import { AgentService } from 'src/app/services/agent.service';
import { ToastService } from 'src/app/shared/toast.service';
import { phoneError, normalizePhone } from 'src/app/shared/phone-rules';
import { LoadingController, AlertController } from '@ionic/angular';
import { ActivatedRoute, Router } from '@angular/router';
import { FormGroup, FormBuilder } from '@angular/forms';
import { Storage } from '@ionic/storage';
import { environment } from 'src/environments/environment';
import { ClinicService } from 'src/app/services/clinic.service';

@Component({
  selector: 'app-edit',
  templateUrl: './edit.page.html',
  styleUrls: ['./edit.page.scss'],
})
export class EditPage implements OnInit {
  child: any;
  cities: string[] = [
    'Karachi', 'Lahore', 'Faisalabad', 'Rawalpindi', 'Gujranwala',
    'Peshawar', 'Multan', 'Hyderabad', 'Islamabad', 'Quetta',
    'Bahawalpur', 'Sargodha', 'Sialkot', 'Sukkur', 'Larkana',
    'Sheikhupura', 'Rahim Yar Khan', 'Jhang', 'Dera Ghazi Khan', 'Gujrat',
    'Sahiwal', 'Wah Cantonment', 'Mardan', 'Kasur', 'Okara',
    'Mingora', 'Nawabshah', 'Chiniot', 'Kotri', 'Kāmoke',
    'Hafizabad', 'Sadiqabad', 'Mirpur Khas', 'Burewala', 'Kohat'
  ];
  filteredCities: string[];
  fg: FormGroup;
  isCnicRequired: boolean = false;
  check:string = '';
  agents: any[] = [];
  Agent: any;
  Nationality: any;
  // Move-clinic (doctor only): the clinic the patient is in now, and the doctor's clinics to pick from.
  doctorClinics: any[] = [];
  originalClinicId: number = null;

  constructor(
    public loadingController: LoadingController,
    public alertController: AlertController,
    public router: Router,
    public route: ActivatedRoute,
    private formBuilder: FormBuilder,
    public cityService: CityService,
    public childService: ChildService,
    public agentService: AgentService,
    private toastService: ToastService,
    private storage: Storage,
    private clinicService: ClinicService,
  ) {
  }

  ngOnInit() {
    this.fg = this.formBuilder.group({
      'Id': [null],
      'ClinicId': [null],
      'Name': [null],
      'FatherName': [null],
      'Email': [null],
      'DOB': [null],
      'CountryCode': [null],
      'MobileNumber': [null],
      'PreferredDayOfWeek': [null],
      'Gender': [null],
      'City': [null],
      'CNIC': [''],
      'PreferredDayOfReminder': 0,
      'IsEPIDone': [null],
      'IsVerified': [null],
      'PreferredSchedule': [null],
      'Type': [null],
      'AgentId': [null],
      'Nationality': [null],
    });
    this.getchild();
    this.fetchAgent();
    this.loadDoctorClinics();
  }

  // Only a doctor sees the Clinic field, and only with more than one clinic.
  async loadDoctorClinics() {
    const user = await this.storage.get(environment.USER);
    if (!user || user.UserType !== 'DOCTOR') { return; }
    const doctorId = await this.storage.get(environment.DOCTOR_Id);
    if (!doctorId) { return; }
    this.clinicService.getClinics(Number(doctorId)).subscribe(
      (res: any) => {
        if (res && res.IsSuccess && res.ResponseData && res.ResponseData.length > 1) {
          this.doctorClinics = res.ResponseData;
        }
      },
      () => { }
    );
  }

  get clinicChanged(): boolean {
    return this.doctorClinics.length > 1 && this.originalClinicId != null
      && Number(this.fg.value.ClinicId) !== Number(this.originalClinicId);
  }

  clinicName(id: any): string {
    const c = this.doctorClinics.find(x => Number(x.Id) === Number(id));
    return c ? c.Name : '';
  }

  // Save entry point: confirm and move the clinic first (if changed), then run the normal edit.
  async onUpdate() {
    if (!this.clinicChanged) { this.editChild(); return; }
    const to = this.fg.value.ClinicId;
    const alert = await this.alertController.create({
      header: 'Move ' + (this.child ? this.child.Name : 'patient') + ' to ' + this.clinicName(to) + '?',
      message: 'From ' + this.clinicName(this.originalClinicId) + '. The patient will leave that clinic\'s list and appear in ' + this.clinicName(to) + '\'s. Past doses, cash and revenue reports will show this patient under the new clinic.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Move patient', handler: () => { this.moveThenEdit(to); } }
      ]
    });
    await alert.present();
  }

  async moveThenEdit(toClinicId: number) {
    const loading = await this.loadingController.create({ message: 'Moving patient' });
    await loading.present();
    this.childService.moveChildClinic(this.child.Id, Number(toClinicId)).subscribe(
      (res: any) => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.originalClinicId = Number(toClinicId);
          this.toastService.create(res.ResponseData || 'Patient moved');
          this.editChild();
        } else {
          this.fg.controls['ClinicId'].setValue(this.originalClinicId);
          this.toastService.create((res && res.Message) || 'Could not move patient', 'danger');
        }
      },
      (err: any) => {
        loading.dismiss();
        this.fg.controls['ClinicId'].setValue(this.originalClinicId);
        this.toastService.create(err, 'danger');
      }
    );
  }

  updateGender(gender) {
    this.fg.value.Gender = gender;
  }

  checkAvailability(type: string) {
    console.log(type);
    if (type === 'travel') {
      this.isCnicRequired = true; // Show the inputs
console.log(this.isCnicRequired);
      // return true;
    } else {
      this.isCnicRequired = false; // Hide the inputs
      console.log(this.isCnicRequired);
      // return false;
    }
  }

  fetchAgent() {
    this.agentService.getAllAgents().subscribe(
      (agents: any) => {
        this.agents = agents || [];
      },
      (error: any) => {
        console.error('Error fetching agents:', error);
      }
    );
  }


  async getchild() {
    const loading = await this.loadingController.create({
      message: 'Loading',
    });
    await loading.present();
    await this.childService.getChildById(this.route.snapshot.paramMap.get('id')).subscribe(
      (res) => {
        if (res.IsSuccess) {
          this.child = res.ResponseData;
          console.log(this.child);
          loading.dismiss();
          this.fg.controls['Id'].setValue(this.child.Id);
          this.fg.controls['ClinicId'].setValue(this.child.ClinicId);
          this.originalClinicId = this.child.ClinicId;
          this.fg.controls['Name'].setValue(this.child.Name);
          this.fg.controls['FatherName'].setValue(this.child.FatherName);
          this.fg.controls['Email'].setValue(this.child.Email);
          this.fg.controls['DOB'].setValue(this.child.DOB);
          this.fg.controls['CountryCode'].setValue(this.child.CountryCode);
          this.fg.controls['MobileNumber'].setValue(this.child.MobileNumber);
          this.fg.controls['PreferredDayOfWeek'].setValue(this.child.PreferredDayOfWeek);
          this.fg.controls['Gender'].setValue(this.child.Gender);
          this.fg.controls['City'].setValue(this.child.City);
          this.fg.controls['PreferredDayOfReminder'].setValue(this.child.PreferredDayOfReminder + '');
          this.fg.controls['PreferredSchedule'].setValue(this.child.PreferredSchedule);
          this.fg.controls['IsEPIDone'].setValue(this.child.IsEPIDone);
          this.fg.controls['IsVerified'].setValue(this.child.IsVerified);
          this.fg.controls['CNIC'].setValue(this.child.CNIC);
          this.fg.controls['Type'].setValue(this.child.Type);
          this.fg.controls['AgentId'].setValue(this.child.AgentId != null ? this.child.AgentId : null);
          this.fg.controls['Nationality'].setValue(this.child.Nationality);
          this.check = this.child.Type;
          // Check availability and update isCnicRequired
          this.checkAvailability(this.child.Type);
        } else {
          loading.dismiss();
          this.toastService.create(res.Message, 'danger');
        }
      },
      (err) => {
        loading.dismiss();
        this.toastService.create(err, 'danger');
      }
    );
  }

  countryCodes = [
    { name: 'Afghanistan', code: '93' },
    { name: 'Albania', code: '355' },
    { name: 'Algeria', code: '213' },
    { name: 'American Samoa', code: '1-684' },
    { name: 'Andorra', code: '376' },
    { name: 'Angola', code: '244' },
    { name: 'Anguilla', code: '1-264' },
    { name: 'Antarctica', code: '672' },
    { name: 'Antigua and Barbuda', code: '1-268' },
    { name: 'Argentina', code: '54' },
    { name: 'Armenia', code: '374' },
    { name: 'Aruba', code: '297' },
    { name: 'Australia', code: '61' },
    { name: 'Austria', code: '43' },
    { name: 'Azerbaijan', code: '994' },
    { name: 'Bahamas', code: '1-242' },
    { name: 'Bahrain', code: '973' },
    { name: 'Bangladesh', code: '880' },
    { name: 'Barbados', code: '1-246' },
    { name: 'Belarus', code: '375' },
    { name: 'Belgium', code: '32' },
    { name: 'Belize', code: '501' },
    { name: 'Benin', code: '229' },
    { name: 'Bermuda', code: '1-441' },
    { name: 'Bhutan', code: '975' },
    { name: 'Bolivia', code: '591' },
    { name: 'Bosnia and Herzegovina', code: '387' },
    { name: 'Botswana', code: '267' },
    { name: 'Brazil', code: '55' },
    { name: 'British Indian Ocean Territory', code: '246' },
    { name: 'British Virgin Islands', code: '1-284' },
    { name: 'Brunei', code: '673' },
    { name: 'Bulgaria', code: '359' },
    { name: 'Burkina Faso', code: '226' },
    { name: 'Burundi', code: '257' },
    { name: 'Cambodia', code: '855' },
    { name: 'Cameroon', code: '237' },
    { name: 'Canada', code: '1' },
    { name: 'Cape Verde', code: '238' },
    { name: 'Cayman Islands', code: '1-345' },
    { name: 'Central African Republic', code: '236' },
    { name: 'Chad', code: '235' },
    { name: 'Chile', code: '56' },
    { name: 'China', code: '86' },
    { name: 'Christmas Island', code: '61' },
    { name: 'Cocos Islands', code: '61' },
    { name: 'Colombia', code: '57' },
    { name: 'Comoros', code: '269' },
    { name: 'Cook Islands', code: '682' },
    { name: 'Costa Rica', code: '506' },
    { name: 'Croatia', code: '385' },
    { name: 'Cuba', code: '53' },
    { name: 'Curacao', code: '599' },
    { name: 'Cyprus', code: '357' },
    { name: 'Czech Republic', code: '420' },
    { name: 'Democratic Republic of the Congo', code: '243' },
    { name: 'Denmark', code: '45' },
    { name: 'Djibouti', code: '253' },
    { name: 'Dominica', code: '1-767' },
    { name: 'Dominican Republic', code: '1-809' },
    { name: 'East Timor', code: '670' },
    { name: 'Ecuador', code: '593' },
    { name: 'Egypt', code: '20' },
    { name: 'El Salvador', code: '503' },
    { name: 'Equatorial Guinea', code: '240' },
    { name: 'Eritrea', code: '291' },
    { name: 'Estonia', code: '372' },
    { name: 'Ethiopia', code: '251' },
    { name: 'Falkland Islands', code: '500' },
    { name: 'Faroe Islands', code: '298' },
    { name: 'Fiji', code: '679' },
    { name: 'Finland', code: '358' },
    { name: 'France', code: '33' },
    { name: 'French Polynesia', code: '689' },
    { name: 'Gabon', code: '241' },
    { name: 'Gambia', code: '220' },
    { name: 'Georgia', code: '995' },
    { name: 'Germany', code: '49' },
    { name: 'Ghana', code: '233' },
    { name: 'Gibraltar', code: '350' },
    { name: 'Greece', code: '30' },
    { name: 'Greenland', code: '299' },
    { name: 'Grenada', code: '1-473' },
    { name: 'Guam', code: '1-671' },
    { name: 'Guatemala', code: '502' },
    { name: 'Guernsey', code: '44-1481' },
    { name: 'Guinea', code: '224' },
    { name: 'Guinea-Bissau', code: '245' },
    { name: 'Guyana', code: '592' },
    { name: 'Haiti', code: '509' },
    { name: 'Honduras', code: '504' },
    { name: 'Hong Kong', code: '852' },
    { name: 'Hungary', code: '36' },
    { name: 'Iceland', code: '354' },
    { name: 'India', code: '91' },
    { name: 'Indonesia', code: '62' },
    { name: 'Iran', code: '98' },
    { name: 'Iraq', code: '964' },
    { name: 'Ireland', code: '353' },
    { name: 'Isle of Man', code: '44-1624' },
    { name: 'Israel', code: '972' },
    { name: 'Italy', code: '39' },
    { name: 'Ivory Coast', code: '225' },
    { name: 'Jamaica', code: '1-876' },
    { name: 'Japan', code: '81' },
    { name: 'Jersey', code: '44-1534' },
    { name: 'Jordan', code: '962' },
    { name: 'Kazakhstan', code: '7' },
    { name: 'Kenya', code: '254' },
    { name: 'Kiribati', code: '686' },
    { name: 'Kosovo', code: '383' },
    { name: 'Kuwait', code: '965' },
    { name: 'Kyrgyzstan', code: '996' },
    { name: 'Laos', code: '856' },
    { name: 'Latvia', code: '371' },
    { name: 'Lebanon', code: '961' },
    { name: 'Lesotho', code: '266' },
    { name: 'Liberia', code: '231' },
    { name: 'Libya', code: '218' },
    { name: 'Liechtenstein', code: '423' },
    { name: 'Lithuania', code: '370' },
    { name: 'Luxembourg', code: '352' },
    { name: 'Macau', code: '853' },
    { name: 'Macedonia', code: '389' },
    { name: 'Madagascar', code: '261' },
    { name: 'Malawi', code: '265' },
    { name: 'Malaysia', code: '60' },
    { name: 'Maldives', code: '960' },
    { name: 'Mali', code: '223' },
    { name: 'Malta', code: '356' },
    { name: 'Marshall Islands', code: '692' },
    { name: 'Mauritania', code: '222' },
    { name: 'Mauritius', code: '230' },
    { name: 'Mayotte', code: '262' },
    { name: 'Mexico', code: '52' },
    { name: 'Micronesia', code: '691' },
    { name: 'Moldova', code: '373' },
    { name: 'Monaco', code: '377' },
    { name: 'Mongolia', code: '976' },
    { name: 'Montenegro', code: '382' },
    { name: 'Montserrat', code: '1-664' },
    { name: 'Morocco', code: '212' },
    { name: 'Mozambique', code: '258' },
    { name: 'Myanmar', code: '95' },
    { name: 'Namibia', code: '264' },
    { name: 'Nauru', code: '674' },
    { name: 'Nepal', code: '977' },
    { name: 'Netherlands', code: '31' },
    { name: 'Netherlands Antilles', code: '599' },
    { name: 'New Caledonia', code: '687' },
    { name: 'New Zealand', code: '64' },
    { name: 'Nicaragua', code: '505' },
    { name: 'Niger', code: '227' },
    { name: 'Nigeria', code: '234' },
    { name: 'Niue', code: '683' },
    { name: 'North Korea', code: '850' },
    { name: 'Northern Mariana Islands', code: '1-670' },
    { name: 'Norway', code: '47' },
    { name: 'Oman', code: '968' },
    { name: 'Pakistan', code: '92' },
    { name: 'Palau', code: '680' },
    { name: 'Palestine', code: '970' },
    { name: 'Panama', code: '507' },
    { name: 'Papua New Guinea', code: '675' },
    { name: 'Paraguay', code: '595' },
    { name: 'Peru', code: '51' },
    { name: 'Philippines', code: '63' },
    { name: 'Pitcairn', code: '870' },
    { name: 'Poland', code: '48' },
    { name: 'Portugal', code: '351' },
    { name: 'Puerto Rico', code: '1-787' },
    { name: 'Qatar', code: '974' },
    { name: 'Republic of the Congo', code: '242' },
    { name: 'Reunion', code: '262' },
    { name: 'Romania', code: '40' },
    { name: 'Russia', code: '7' },
    { name: 'Rwanda', code: '250' },
    { name: 'Saint Barthelemy', code: '590' },
    { name: 'Saint Helena', code: '290' },
    { name: 'Saint Kitts and Nevis', code: '1-869' },
    { name: 'Saint Lucia', code: '1-758' },
    { name: 'Saint Martin', code: '590' },
    { name: 'Saint Pierre and Miquelon', code: '508' },
    { name: 'Saint Vincent and the Grenadines', code: '1-784' },
    { name: 'Samoa', code: '685' },
    { name: 'San Marino', code: '378' },
    { name: 'Sao Tome and Principe', code: '239' },
    { name: 'Saudi Arabia', code: '966' },
    { name: 'Senegal', code: '221' },
    { name: 'Serbia', code: '381' },
    { name: 'Seychelles', code: '248' },
    { name: 'Sierra Leone', code: '232' },
    { name: 'Singapore', code: '65' },
    { name: 'Sint Maarten', code: '1-721' },
    { name: 'Slovakia', code: '421' },
    { name: 'Slovenia', code: '386' },
    { name: 'Solomon Islands', code: '677' },
    { name: 'Somalia', code: '252' },
    { name: 'South Africa', code: '27' },
    { name: 'South Korea', code: '82' },
    { name: 'South Sudan', code: '211' },
    { name: 'Spain', code: '34' },
    { name: 'Sri Lanka', code: '94' },
    { name: 'Sudan', code: '249' },
    { name: 'Suriname', code: '597' },
    { name: 'Svalbard and Jan Mayen', code: '47' },
    { name: 'Swaziland', code: '268' },
    { name: 'Sweden', code: '46' },
    { name: 'Switzerland', code: '41' },
    { name: 'Syria', code: '963' },
    { name: 'Taiwan', code: '886' },
    { name: 'Tajikistan', code: '992' },
    { name: 'Tanzania', code: '255' },
    { name: 'Thailand', code: '66' },
    { name: 'Togo', code: '228' },
    { name: 'Tokelau', code: '690' },
    { name: 'Tonga', code: '676' },
    { name: 'Trinidad and Tobago', code: '1-868' },
    { name: 'Tunisia', code: '216' },
    { name: 'Turkey', code: '90' },
    { name: 'Turkmenistan', code: '993' },
    { name: 'Turks and Caicos Islands', code: '1-649' },
    { name: 'Tuvalu', code: '688' },
    { name: 'U.S. Virgin Islands', code: '1-340' },
    { name: 'Uganda', code: '256' },
    { name: 'Ukraine', code: '380' },
    { name: 'United Arab Emirates', code: '971' },
    { name: 'United Kingdom', code: '44' },
    { name: 'United States', code: '1' },
    { name: 'Uruguay', code: '598' },
    { name: 'Uzbekistan', code: '998' },
    { name: 'Vanuatu', code: '678' },
    { name: 'Vatican', code: '379' },
    { name: 'Venezuela', code: '58' },
    { name: 'Vietnam', code: '84' },
    { name: 'Wallis and Futuna', code: '681' },
    { name: 'Western Sahara', code: '212' },
    { name: 'Yemen', code: '967' },
    { name: 'Zambia', code: '260' },
    { name: 'Zimbabwe', code: '263' },
  ];

  // Number-change popup (SiblingsOnNumber warning): other patients on the old number,
  // nothing pre-ticked. Ticked ids are sent as MoveSiblingIds on the re-send.
  siblingSheet: { Id: number, Name: string, checked: boolean }[] = null;
  newNumberLabel = '';
  pendingConfirmMerge = false;

  get allSiblingsTicked(): boolean {
    return !!this.siblingSheet && this.siblingSheet.every(s => s.checked);
  }

  toggleAllSiblings() {
    const on = !this.allSiblingsTicked;
    this.siblingSheet.forEach(s => s.checked = on);
  }

  cancelSiblingSheet() {
    this.siblingSheet = null;
  }

  saveSiblingSheet() {
    const ids = this.siblingSheet.filter(s => s.checked).map(s => s.Id);
    this.siblingSheet = null;
    this.editChild(this.pendingConfirmMerge, ids);
  }

  async editChild(confirmMerge: boolean = false, moveSiblingIds: number[] = null) {
    // Existing stored numbers are grandfathered: only check when the number or code was changed.
    const cc = this.fg.value.CountryCode;
    const changed = !this.child ||
      String(this.fg.value.MobileNumber || '') !== String(this.child.MobileNumber || '') ||
      String(cc || '') !== String(this.child.CountryCode || '');
    if (changed) {
      const msg = normalizePhone(cc, this.fg.value.MobileNumber) ? phoneError(cc, this.fg.value.MobileNumber) : 'Mobile number is required.';
      if (msg) {
        this.toastService.create(msg, 'danger');
        return;
      }
      this.fg.controls['MobileNumber'].setValue(normalizePhone(cc, this.fg.value.MobileNumber));
    }
    const loading = await this.loadingController.create({
      message: 'Loading'
    });
    await loading.present();
    // IsSkip doubles as the "merge anyway" confirm flag for the same-name guard
    // on the backend (ChildController.Put). Only sent true after the doctor
    // confirms the merge warning.
    const payload = { ...this.fg.value, IsSkip: confirmMerge, MoveSiblingIds: moveSiblingIds };
    // Same rule as the add page (add.page.ts): names, nationality and CNIC are saved in capitals.
    ['Name', 'FatherName', 'Nationality', 'CNIC'].forEach(k => {
      if (typeof payload[k] === 'string') payload[k] = payload[k].trim().toUpperCase();
    });
    await this.childService.editChild(payload)
      .subscribe(res => {
        loading.dismiss();
        if (res.IsSuccess) {
          // Backend returns a message when a merge happened; fall back to the
          // generic text for a plain edit.
          this.toastService.create(res.Message || "successfully updated");
          this.router.navigate(['/members/child/']);
        }
        else if (res.IsWarning && res.RuleCode === 'SiblingsOnNumber') {
          this.pendingConfirmMerge = confirmMerge;
          this.newNumberLabel = '+' + this.fg.value.CountryCode + ' ' + this.fg.value.MobileNumber;
          this.siblingSheet = ((res.ResponseData && res.ResponseData.Siblings) || []).map(s => ({ Id: s.Id, Name: s.Name, checked: false }));
        }
        else if (res.IsWarning && res.RuleCode === 'MergeNameClash') {
          this.presentMergeConfirm(res.Message, moveSiblingIds);
        }
        else {
          this.toastService.create(res.Message, 'danger');
        }
      }, (err) => {
        loading.dismiss();
        this.toastService.create(err, 'danger')
      });
  }

  async presentMergeConfirm(message: string, moveSiblingIds: number[] = null) {
    const alert = await this.alertController.create({
      header: 'Merge patient records?',
      message: message,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Merge anyway',
          handler: () => { this.editChild(true, moveSiblingIds); }
        }
      ]
    });
    await alert.present();
  }
  

  filterCities(event: any) {
    const searchTerm = event.toLowerCase();
    this.filteredCities = this.cities.filter(city =>
      city.toLowerCase().includes(searchTerm)
    );
  }
}
