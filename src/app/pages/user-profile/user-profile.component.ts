import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../services/core/supabase.service';
import { SportCard, Player } from '../../models/app.interface';
import { UserService } from '../../services/user/user.service';
import { Router } from '@angular/router';
import { SportsSelectorComponent } from '../components/sports-selector/sports-selector.component';
import { BackButtonComponent } from '../../components/back-button/back-button.component';


@Component({
  selector: 'app-user-profile',
  imports: [
    CommonModule,
    FormsModule,
    SportsSelectorComponent,
    BackButtonComponent
  ],
  standalone: true,
  templateUrl: './user-profile.component.html',
  styleUrls: ['./user-profile.component.css']
})


export class UserProfileComponent {
  profile: Player = {
    id: '',
    name: '',
    email: '',
    password: '',
    phone: '',
    language: 'es',
    avatar_url: '',
    zone: '',
    city: '',
    position: '',
    birthdate: '',
    gender: '',
    notifications: true
  };

  loading = false;
  avatarFile: File | null = null;


sports: SportCard[] = [
  {
  key: 'padel',
  name: 'Pádel',
  image: 'assets/images/sports/padel/padel-player-man.jpeg',
  color: 'color-padel',
  selected: false,
  level: '',
  disabled: false,
  },
  {
  key: 'tennis',
  name: 'Tenis',
  image: 'assets/images/sports/tennis/tennis-player-woman.jpeg',
  color: 'color-tenis',
  selected: false,
  level: '',
  disabled: false,
  },
  {
  key: 'basket',
  name: 'Baloncesto',
  image: 'assets/images/sports/basket/basket-player-man.jpeg',
  color: 'color-baloncesto',
  selected: false,
  level: '',
  disabled: true,
  },
  {
  key: 'football',
  name: 'Fútbol',
  image: 'assets/images/sports/football/football-player-woman.jpeg',
  color: 'color-futbol',
  selected: false,
  level: '',
  disabled: true,
  },
];

selectedSports: SportCard[] = [];

private supabase = inject(SupabaseService);
private userService = inject(UserService);
private router = inject(Router);

constructor() {}


async onAvatarSelected(event: any) {
  const file = event.target.files[0];
  if (!file) return;
  // No subimos aún. Guardamos y lo subimos tras tener sesión activa
  this.avatarFile = file;
}

onSportsSelected(sports: SportCard[]) {
  this.selectedSports = sports;
}

async saveProfile() {
  this.loading = true;
  try {
    // 1) Crear el usuario en Auth
    const { data, error: signUpError } = await this.supabase.signUp(
      this.profile.email,
      this.profile.password
    );
    console.log('Sign up response:', data, signUpError);
    if (signUpError) throw signUpError;

    // Si la confirmación de email está activada, no habrá sesión.
    // En ese caso, no intentamos subir avatar ni crear el player todavía.
    if (!data.session) {
      console.info('Registro creado. Revisa tu email para confirmar la cuenta antes de continuar.');
      return;
    }

    // 2) Ya hay sesión (confirmación desactivada). Ahora sí podemos subir el avatar
    if (this.avatarFile) {
      this.profile.avatar_url = await this.supabase.uploadAvatar(this.avatarFile);
    }

    // 3) Insertar el player con el id del usuario autenticado
    await this.userService.createUser({
      id: data.user?.id || '',
      name: this.profile.name,
      email: this.profile.email,
      avatar_url: this.profile.avatar_url,
      language: this.profile.language,
      phone: this.profile.phone,
      password: this.profile.password,
      birthdate: this.profile.birthdate,
      gender: this.profile.gender,
      position: this.profile.position,
      notifications: this.profile.notifications,
      city: this.profile.city,
      zone: this.profile.zone,
    });

    // No intentes hacer sign-in otra vez: ya hay sesión si hemos llegado aquí
    this.router.navigate(['/dashboard']);
  } catch (err) {
    console.error(err);
  } finally {
    this.loading = false;
  }
}

goToNextTest() {
  this.router.navigate(['/dashboard']);
}


}
