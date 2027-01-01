// Import the functions you need from the SDKs you need
import { initializeApp } from 'firebase/app';
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
export const firebaseConfig = {
  apiKey: 'AIzaSyDdUpyZUfNF82Za0I6ZwyT7c0zp1-Lasn4',
  authDomain: 'sportcenter-dc002.firebaseapp.com',
  projectId: 'sportcenter-dc002',
  storageBucket: 'sportcenter-dc002.firebasestorage.app',
  messagingSenderId: '771546243982',
  appId: '1:771546243982:web:8a7e8867c7d6c4eb167adf',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const firebaseVapidKey = 'BJhoqWNy1-uBdn9vjMI4NH9cVuVX5y2eiiWrriW5KCvPi4fTNXp6xmNrRt4VCwTW_c0D4Ig-6k2dd4cT85tufW4';
/**
 * Configuración de la app.
 *
 * useMock = true  -> todo funciona con datos simulados en el navegador (localStorage).
 * useMock = false -> se usará Supabase (fase siguiente). Rellena entonces url y anonKey.
 *
 * La anon key de Supabase es pública por diseño, pero solo es segura si el RLS está bien
 * configurado. NUNCA pongas aquí la service_role key.
 */
export const environment = {
  useMock: false,
  supabase: {
    url: 'https://xnhkyqflvfqjbmcbzzct.supabase.co',
    anonKey: 'sb_publishable_KONso1qTgvw5TBgPO0IUMw_8jjWR_1w',
  },
};
