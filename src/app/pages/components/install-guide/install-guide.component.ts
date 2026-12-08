import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InstallService, Platform } from '../../../services/install/install.service';

interface Step {
  title: string;
  text: string;
  image?: string;
  alt?: string;
}

/**
 * Explica cómo instalar la app en el móvil y permitir las notificaciones (imprescindible para recibir push).
 */
@Component({
  selector: 'app-install-guide',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './install-guide.component.html',
  styleUrl: './install-guide.component.css',
})
export class InstallGuideComponent {
  protected install = inject(InstallService);

  /** Versión plegable (para perfil y notificaciones). */
  @Input() compact = false;

  readonly tab = signal<Exclude<Platform, 'desktop'>>(this.install.platform === 'ios' ? 'ios' : 'android');

  readonly ios: Step[] = [
    { title: 'Abre la web en Safari', text: 'Tiene que ser Safari (no Chrome ni el navegador de otra app) y necesitas iOS 16.4 o superior.', image: 'assets/images/install/ios-1-safari.svg', alt: 'Abrir la web en Safari' },
    { title: 'Pulsa «Compartir»', text: 'Es el botón del cuadrado con una flecha hacia arriba, en la barra inferior de Safari.', image: 'assets/images/install/ios-2-share.svg', alt: 'Botón Compartir de Safari' },
    { title: 'Elige «Añadir a pantalla de inicio»', text: 'Desliza el menú hasta encontrarlo y pulsa «Añadir». Aparecerá el icono de la app en tu pantalla de inicio.', image: 'assets/images/install/ios-3-add.svg', alt: 'Opción Añadir a pantalla de inicio' },
    { title: 'Abre la app desde su icono', text: 'Úsala siempre desde ese icono: las notificaciones solo funcionan si la app se abre desde la pantalla de inicio.' },
    { title: 'Permite las notificaciones', text: 'Entra en tu perfil, activa «Avisos en el móvil» y pulsa «Permitir» cuando iOS lo pregunte.', image: 'assets/images/install/allow-notifications.svg', alt: 'Permitir notificaciones' },
  ];

  readonly android: Step[] = [
    { title: 'Abre la web en Chrome', text: 'Si te aparece el botón «Instalar app» de esta pantalla, púlsalo y salta al paso 3.' },
    { title: 'Abre el menú ⋮ y elige «Instalar aplicación»', text: 'En algunos móviles pone «Añadir a pantalla de inicio». Es el mismo paso.', image: 'assets/images/install/android-1-menu.svg', alt: 'Menú de Chrome' },
    { title: 'Confirma «Instalar»', text: 'Aparecerá el icono de la app en tu pantalla de inicio y en el cajón de aplicaciones.', image: 'assets/images/install/android-2-install.svg', alt: 'Instalar la aplicación' },
    { title: 'Abre la app desde su icono', text: 'Así se abre a pantalla completa, como cualquier otra app.' },
    { title: 'Permite las notificaciones', text: 'Entra en tu perfil, activa «Avisos en el móvil» y pulsa «Permitir». Si las bloqueaste: Ajustes del móvil → Aplicaciones → Sports Championships → Notificaciones.', image: 'assets/images/install/allow-notifications.svg', alt: 'Permitir notificaciones' },
  ];

  get steps(): Step[] {
    return this.tab() === 'ios' ? this.ios : this.android;
  }

  async installNow(): Promise<void> {
    await this.install.prompt();
  }
}
