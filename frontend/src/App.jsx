import React, { useEffect, useMemo, useRef, useState } from 'react';
import AdminLoginGate from './components/AdminLoginGate.jsx';
import BackofficePanel from './components/BackofficePanel.jsx';
import BrandLogo from './components/BrandLogo.jsx';
import ChatGeoCard from './components/ChatGeoCard.jsx';
import DemoAuthGate from './components/DemoAuthGate.jsx';
import EmergencyScreen from './components/EmergencyScreen.jsx';
import NearbyHelpPanel from './components/NearbyHelpPanel.jsx';
import {
  buildEmergencyViewModel,
  detectLocalRedSubtype,
  getOfflineEmergencyConfig,
} from './utils/emergencyClient.js';
import {
  buscarComunaEnIndice,
  buscarEstablecimientoDirecto,
  cargarEstablecimientosRegion,
  cargarIndiceRegiones,
  cargarRegistrosPorCoordenada,
  construirEnlaceComoLlegar,
  detectarConsultaUbicacionCercana,
  obtenerUbicacionEfimeraNavegador,
} from './utils/geoClient.js';
import { renderMarkdownSafe, stripBasicPii } from './utils/markdown.js';

const STAGE_PILLS_BY_AGE = {
  '0-2': [
    { label: 'Llanto en lactantes', query: '¿Cómo calmar el llanto prolongado de un bebé en acogimiento de 0 a 2 años?' },
    { label: 'Rutina de sueño', query: '¿Qué rutinas ayudan a que un niño pequeño duerma seguro y tranquilo?' },
  ],
  '3-5': [
    { label: 'Pataletas 3–5 años', query: '¿Cómo acompañar una pataleta de un niño de 3 a 5 años con crianza respetuosa?' },
    { label: 'Miedo a separarse', query: '¿Cómo ayudar a un niño pequeño cuando tiene miedo al separarse o al dormir?' },
  ],
  '6-11': [
    { label: 'Colegio y emociones', query: '¿Cómo apoyar a un niño de edad escolar que muestra frustración o enojo?' },
    { label: 'Visitas familia de origen', query: '¿Cómo preparar y acompañar a un niño antes y después de las visitas con su familia de origen?' },
  ],
  '12-17': [
    { label: 'Límites con adolescentes', query: '¿Cómo conversar y establecer acuerdos respetuosos con un adolescente en acogimiento?' },
    { label: 'Autonomía y transición', query: '¿Cómo acompañar a un adolescente en su autonomía y preparación para el egreso?' },
  ],
};

const SIDEBAR_TOPICS = [
  {
    label: 'Llanto y desregulación',
    query: '¿Qué hago si el niño está llorando intensamente o tiene una pataleta de madrugada?',
    icon: 'alert',
  },
  {
    label: 'Vínculo y acercamiento',
    query: 'Me cuesta acercarme al niño acogido, ¿cómo fortalecer el apego seguro y la confianza?',
    icon: 'heart',
  },
  {
    label: 'Transición y egreso',
    query: '¿Cómo preparar al niño y a nuestra familia para una despedida y transición hacia adopción o reunificación?',
    icon: 'arrow',
  },
  {
    label: 'Marco legal vigente',
    query: '¿Qué establece la Ley 21.302 y la Ley 21.760 sobre familias de acogida y adopción en Chile?',
    icon: 'book',
  },
  {
    label: 'Autocuidado y duelo',
    query: '¿Cómo prevenir el desgaste emocional y cuidar mi salud mental como cuidador de acogida?',
    icon: 'shield',
  },
];

const QUICK_PILLS = [
  { label: 'Miedo nocturno', query: '¿Qué hago si el niño tiene miedo de dormir solo por la noche?' },
  { label: 'Historia de vida', query: '¿Cómo hablar con el niño sobre su historia de vida y por qué vive en familia de acogida?' },
  { label: 'Postular a FAE', query: '¿Cuáles son los requisitos y etapas para ser familia de acogida en Chile?' },
  { label: 'Pataletas y calma', query: '¿Cómo acompañar una pataleta o desborde emocional sin castigos?' },
];

const OTHER_CHANNELS = [
  { number: '147', name: '147 · Fono Niños (Carabineros)', desc: 'Orientación y denuncia ante vulneración de derechos de NNA (24/7).', service: 'Fono Niños (Carabineros)' },
  { number: '149', name: '149 · Fono Familia (Carabineros)', desc: 'Violencia intrafamiliar y orientación de emergencia (24/7).', service: 'Fono Familia (Carabineros)' },
  { number: '*4141', name: '*4141 · Prevención del Suicidio', desc: 'Atención gratuita y confidencial del Ministerio de Salud (24/7).', service: 'Línea de Prevención del Suicidio' },
  { number: '800 200 818', name: '800 200 818 · Fonoinfancia', desc: 'Orientación psicológica gratuita en crianza (lunes a viernes, horario hábil).', service: 'Fonoinfancia' },
];

function getDailyGreeting() {
  const h = new Date().getHours();
  if (h >= 6 && h < 12) return 'Buenos días, estamos aquí para acompañarte';
  if (h >= 12 && h < 20) return 'Buenas tardes, ¿en qué podemos orientarte hoy?';
  return 'No estás sola esta noche. ¿En qué podemos ayudarte?';
}

function TopicIcon({ type }) {
  if (type === 'alert') {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>;
  }
  if (type === 'heart') {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>;
  }
  if (type === 'arrow') {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>;
  }
  if (type === 'book') {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>;
  }
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>;
}

const STORAGE_SESSION_KEY = 'fae_demo_session';
const GUEST_SESSION_STORAGE_KEY = 'fae_guest_ephemeral_conv';

function getConvStorageKey(session) {
  if (!session || session.mode !== 'familia') return null;
  return `fae_convs_${session.email || session.name || 'familia'}`;
}

function clearLegacyGuestStorage() {
  try {
    sessionStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
  } catch {}
}

function loadSavedConversations(session) {
  const key = getConvStorageKey(session);
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveConversationsToStorage(session, convs) {
  const key = getConvStorageKey(session);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(convs.slice(0, 25)));
  } catch {
    // quota exceeded -> ignore gracefully
  }
}

export default function App() {
  // Jamás exponer la ruta secreta de administración en el bundle JS: se valida en servidor (/api/auth/portal-access)
  const [isAdminRoute, setIsAdminRoute] = useState(false);
  const [adminPortalSlug, setAdminPortalSlug] = useState('');
  const [adminRequire2fa, setAdminRequire2fa] = useState(true);
  // Jamás confiar en sesiones falsificables desde localStorage: verificar siempre cookie HttpOnly con /api/auth/me
  const [session, setSession] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [conversations, setConversations] = useState([]);

  useEffect(() => {
    try { localStorage.removeItem(STORAGE_SESSION_KEY); } catch {}
    clearLegacyGuestStorage();
    const rawSlug =
      typeof window !== 'undefined'
        ? window.location.pathname.replace(/^\/+|\/+$/g, '')
        : '';

    const checkPortal =
      rawSlug && !rawSlug.includes('/') && rawSlug !== 'admin' && rawSlug !== 'backoffice'
        ? fetch(`/api/auth/portal-access?slug=${encodeURIComponent(rawSlug)}`, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : { allowed: false }))
            .catch(() => ({ allowed: false }))
        : Promise.resolve({ allowed: false });

    checkPortal
      .then((portalRes) => {
        const isAdminPortal = Boolean(portalRes?.allowed);
        if (isAdminPortal) {
          setIsAdminRoute(true);
          setAdminPortalSlug(rawSlug);
          setAdminRequire2fa(portalRes?.require2fa !== false);
          // Inyectar meta robots noindex en la ruta privada de administración
          let meta = document.querySelector('meta[name="robots"]');
          if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'robots';
            document.head.appendChild(meta);
          }
          meta.content = 'noindex, nofollow, noarchive';
        } else if (rawSlug && typeof window !== 'undefined') {
          window.history.replaceState(null, '', '/');
        }

        // Consultar EXCLUSIVAMENTE la sesión del portal actual (aísla pestaña pública de pestaña admin)
        const portalParam = isAdminPortal ? 'admin' : 'familia';
        return fetch(`/api/auth/me?portal=${portalParam}`, { credentials: 'include' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
          .then((d) => ({ d, isAdminPortal }));
      })
      .then(({ d, isAdminPortal }) => {
        if (d?.authenticated && d.user) {
          const u = d.user;
          const isBackofficeUser = u.rol !== 'familia';
          // Defensa en profundidad: jamás cargar sesión backoffice en la web pública ni familia en la ruta admin
          if (isAdminPortal !== isBackofficeUser) return;
          setSession({
            mode: isBackofficeUser ? 'backoffice' : 'familia',
            id: u.id,
            rol: u.rol,
            name: u.nombre,
            email: u.correo,
            context: u.context,
            perfil: u.perfil,
            duplaContacto: u.duplaContacto,
            mfaVerificado: Boolean(u.mfaVerificado),
          });
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 900);

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('fae_theme');
      return saved === 'navy' ? 'navy' : 'sand';
    } catch {
      return 'sand';
    }
  });

  const [fontSize, setFontSize] = useState(() => {
    try {
      return localStorage.getItem('fae_font_size') || 'md';
    } catch {
      return 'md';
    }
  });

  const [helpOpen, setHelpOpen] = useState(false);
  const [emergencyConfig, setEmergencyConfig] = useState(() => getOfflineEmergencyConfig());
  const [emergencySubtype, setEmergencySubtype] = useState('general_rojo');
  const [emergencyContextGeo, setEmergencyContextGeo] = useState('general');
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [autoLocateNearby, setAutoLocateNearby] = useState(false);
  const [simCallInfo, setSimCallInfo] = useState(null);

  const [puenteOpen, setPuenteOpen] = useState(false);
  const [puenteDraft, setPuenteDraft] = useState('');
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const [speakingId, setSpeakingId] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState('');
  const [showHomeView, setShowHomeView] = useState(false);
  const [toast, setToast] = useState('');

  const chatStreamRef = useRef(null);
  const lastAssistantRef = useRef(null);
  const textareaRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceRecRef = useRef(null);
  const voiceModeRef = useRef(false);
  const toastTimerRef = useRef(null);
  const navStateRef = useRef({});
  const handlingPopstateRef = useRef(false);
  const lastHistoryViewRef = useRef(null);

  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);

  const greeting = useMemo(() => getDailyGreeting(), []);
  const supportsDictation = useMemo(
    () => Boolean(typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)),
    []
  );

  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2500);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('fae_theme', theme); } catch {}
  }, [theme]);

  useEffect(() => {
    if (fontSize === 'md') document.documentElement.removeAttribute('data-font-size');
    else document.documentElement.setAttribute('data-font-size', fontSize);
    try { localStorage.setItem('fae_font_size', fontSize); } catch {}
  }, [fontSize]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 900);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setHelpOpen(false);
        setPuenteOpen(false);
        setAccountModalOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Sincronización del historial del navegador (PC y gesto/botón "Atrás" en celular):
  // Evita salir bruscamente de la app al presionar Atrás y navega de vuelta al menú de Inicio.
  navStateRef.current = {
    authChecked,
    isAdminRoute,
    session,
    helpOpen,
    nearbyOpen,
    accountModalOpen,
    puenteOpen,
    mobileMenuOpen,
    voiceMode,
    hasActiveChat: messages.length > 0 && !showHomeView,
  };

  useEffect(() => {
    if (!authChecked || isAdminRoute || typeof window === 'undefined') return;
    const currentUrl = window.location.pathname + window.location.search;
    const hasOverlayOrSub =
      helpOpen ||
      nearbyOpen ||
      accountModalOpen ||
      puenteOpen ||
      mobileMenuOpen ||
      voiceMode ||
      (messages.length > 0 && !showHomeView);
    const currentView = !session
      ? helpOpen
        ? 'gate-overlay'
        : 'gate'
      : hasOverlayOrSub
        ? 'subview'
        : 'home';

    if (handlingPopstateRef.current) {
      handlingPopstateRef.current = false;
      lastHistoryViewRef.current = currentView;
      return;
    }

    if (lastHistoryViewRef.current === null) {
      if (currentView === 'home') {
        window.history.replaceState({ faeView: 'home-guard' }, '', currentUrl);
        window.history.pushState({ faeView: 'home' }, '', currentUrl);
      } else {
        window.history.replaceState({ faeView: currentView }, '', currentUrl);
      }
      lastHistoryViewRef.current = currentView;
      return;
    }

    if (currentView !== lastHistoryViewRef.current) {
      if (
        (lastHistoryViewRef.current === 'gate' && (currentView === 'gate-overlay' || currentView === 'home' || currentView === 'subview')) ||
        (lastHistoryViewRef.current === 'home' && currentView === 'subview')
      ) {
        window.history.pushState({ faeView: currentView }, '', currentUrl);
      }
      lastHistoryViewRef.current = currentView;
    }
  }, [
    authChecked,
    isAdminRoute,
    session,
    helpOpen,
    nearbyOpen,
    accountModalOpen,
    puenteOpen,
    mobileMenuOpen,
    voiceMode,
    messages.length,
    showHomeView,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => {
      const s = navStateRef.current;
      if (!s.authChecked || s.isAdminRoute) return;
      if (!s.session) {
        if (s.helpOpen) {
          handlingPopstateRef.current = true;
          setHelpOpen(false);
        }
        return;
      }

      const currentUrl = window.location.pathname + window.location.search;
      handlingPopstateRef.current = true;

      // 1. Si hay un modal, emergencia, mapa cercano, menú móvil o modo voz abierto -> cerrarlo y quedarse en la app
      if (s.accountModalOpen) {
        setAccountModalOpen(false);
        if (s.hasActiveChat) window.history.pushState({ faeView: 'subview' }, '', currentUrl);
        return;
      }
      if (s.puenteOpen) {
        setPuenteOpen(false);
        if (s.hasActiveChat) window.history.pushState({ faeView: 'subview' }, '', currentUrl);
        return;
      }
      if (s.helpOpen) {
        setHelpOpen(false);
        if (s.hasActiveChat) window.history.pushState({ faeView: 'subview' }, '', currentUrl);
        return;
      }
      if (s.nearbyOpen) {
        setNearbyOpen(false);
        if (s.hasActiveChat) window.history.pushState({ faeView: 'subview' }, '', currentUrl);
        return;
      }
      if (s.mobileMenuOpen) {
        setMobileMenuOpen(false);
        if (s.hasActiveChat) window.history.pushState({ faeView: 'subview' }, '', currentUrl);
        return;
      }
      if (s.voiceMode) {
        if (voiceRecRef.current) {
          try { voiceRecRef.current.stop(); } catch {}
          voiceRecRef.current = null;
        }
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        setVoiceListening(false);
        setVoiceInterim('');
        setSpeakingId(null);
        setVoiceMode(false);
        if (s.hasActiveChat) window.history.pushState({ faeView: 'subview' }, '', currentUrl);
        return;
      }

      // 2. Si está dentro de una conversación activa -> volver al menú de Inicio sin salir de la página
      if (s.hasActiveChat) {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        setSpeakingId(null);
        if (s.session.mode !== 'familia') {
          clearLegacyGuestStorage();
          setMessages([]);
          setActiveConvId(null);
          setShowHomeView(false);
        } else {
          setShowHomeView(true);
        }
        return;
      }

      // 3. Si ya está en Inicio en modo invitado -> volver a la pantalla de acceso/bienvenida (sin salir del sitio)
      if (s.session.mode === 'abierto') {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        clearLegacyGuestStorage();
        setSpeakingId(null);
        setActiveConvId(null);
        setMessages([]);
        setShowHomeView(false);
        setSession(null);
        return;
      }

      // 4. Si ya está en Inicio con cuenta iniciada -> mantenerse en Inicio sin sacar de la página
      window.history.pushState({ faeView: 'home' }, '', currentUrl);
      showToast('Ya estás en el menú de inicio.');
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!chatStreamRef.current) return;
    const lastMsg = messages[messages.length - 1];
    // Cuando el usuario envía un mensaje o está cargando, bajar para ver el indicador de escritura
    if (loading || lastMsg?.role === 'user') {
      chatStreamRef.current.scrollTo({
        top: chatStreamRef.current.scrollHeight,
        behavior: 'smooth',
      });
      return;
    }
    // Cuando llega la respuesta del asistente, posicionar suavemente al INICIO de la respuesta (no al final)
    if (lastMsg?.role === 'assistant' && lastAssistantRef.current) {
      lastAssistantRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [messages, loading]);

  // Persistir sesión activa y cargar conversaciones guardadas desde servidor (familia) o sessionStorage (invitado)
  const syncFamilyConversationsFromServer = async () => {
    try {
      const r = await fetch('/api/familia/conversaciones', { credentials: 'include' });
      if (!r.ok) return;
      const d = await r.json();
      if (d?.ok && Array.isArray(d.conversaciones)) {
        setConversations(d.conversaciones);
      }
    } catch {}
  };

  useEffect(() => {
    if (session?.mode === 'familia') {
      syncFamilyConversationsFromServer();
    } else if (session?.mode === 'abierto') {
      clearLegacyGuestStorage();
    }
  }, [session?.mode, session?.email]);

  const handleEnterSession = (nextSession) => {
    setSession(nextSession);
    if (nextSession.mode === 'familia') {
      setConversations([]);
      setMessages([]);
      syncFamilyConversationsFromServer();
    } else {
      clearLegacyGuestStorage();
      setConversations([]);
      setMessages([]);
    }
    setActiveConvId(null);
    setShowHomeView(false);
  };

  // Sincronizar la conversación activa:
  // - Modo familia: cifrada en servidor (/api/familia/conversaciones/:id, 90 días) + caché local
  // - Modo invitado (sin cuenta): jamás guarda información ni en servidor ni en storage del navegador
  const persistThread = (convId, nextMessages, firstTitle) => {
    if (!session || session.mode !== 'familia') return;

    const title = firstTitle.slice(0, 64);
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === convId);
      const updated = {
        id: convId,
        title: idx >= 0 ? prev[idx].title : title,
        updatedAt: Date.now(),
        messages: nextMessages,
      };
      const nextList = idx >= 0
        ? [updated, ...prev.filter((c) => c.id !== convId)]
        : [updated, ...prev];
      saveConversationsToStorage(session, nextList);
      return nextList.slice(0, 25);
    });

    fetch(`/api/familia/conversaciones/${encodeURIComponent(convId)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, messages: nextMessages }),
    }).catch(() => {});
  };

  const handleOpenConversation = (conv) => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingId(null);
    setActiveConvId(conv.id);
    setMessages(conv.messages || []);
    setShowHomeView(false);
    setMobileMenuOpen(false);
  };

  // HU-56: Botón «Inicio» persistente
  // - Con cuenta (familia): vuelve a temas sugeridos sin perder la conversación guardada
  // - Sin cuenta (invitado): no guarda información; limpia la pantalla y vuelve al inicio
  const handleGoHome = () => {
    if (voiceMode) stopVoiceConversation();
    setVoiceMode(false);
    if (session?.mode !== 'familia') {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setSpeakingId(null);
      clearLegacyGuestStorage();
      setMessages([]);
      setActiveConvId(null);
      setShowHomeView(false);
    } else {
      setShowHomeView(true);
    }
    setMobileMenuOpen(false);
  };

  const handleReturnToConversation = () => {
    setShowHomeView(false);
  };

  const handleDeleteConversation = (e, convId) => {
    e.stopPropagation();
    setConversations((prev) => {
      const nextList = prev.filter((c) => c.id !== convId);
      saveConversationsToStorage(session, nextList);
      return nextList;
    });
    if (session?.mode === 'familia') {
      fetch(`/api/familia/conversaciones/${encodeURIComponent(convId)}`, {
        method: 'DELETE',
        credentials: 'include',
      }).catch(() => {});
    }
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
    showToast('Conversación eliminada.');
  };

  // HU-20: Borrar conversación efímera del invitado en un toque
  const handleClearGuestConversation = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingId(null);
    clearLegacyGuestStorage();
    setMessages([]);
    setActiveConvId(null);
    setShowHomeView(false);
    showToast('Conversación limpiada.');
  };

  // HU-25: Descargar todas las conversaciones y datos propios en JSON (PRI-04)
  const handleDownloadFamilyData = async () => {
    try {
      const r = await fetch('/api/familia/datos/exportar', { credentials: 'include' });
      const payload = r.ok
        ? await r.json()
        : { exportado_en: new Date().toISOString(), cuenta: { correo: session?.email }, conversaciones: conversations };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mis-conversaciones-fae.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Descarga de tus datos iniciada.');
    } catch {
      showToast('No se pudo exportar en este momento.');
    }
  };

  // Actualizar preferencias opcionales de etapa y lectura en vivo (HU-27, PRI-02)
  const handleUpdateFamilyPrefs = ({ tramoEdad, estiloLectura }) => {
    setSession((prev) => {
      if (!prev || prev.mode !== 'familia') return prev;
      const nextTramo = tramoEdad !== undefined ? tramoEdad : prev.perfil?.tramo_edad || '';
      const nextEstilo = estiloLectura !== undefined ? estiloLectura : prev.perfil?.estilo_lectura || 'claro';
      return {
        ...prev,
        context: nextTramo ? `Niño/a de acogida: ${nextTramo} años` : null,
        perfil: {
          ...(prev.perfil || {}),
          tramo_edad: nextTramo,
          estilo_lectura: nextEstilo,
        },
      };
    });
    showToast('Preferencias actualizadas.');
  };

  // Vaciar solo el historial de chats sin eliminar la cuenta
  const handleClearAllFamilyChats = async () => {
    if (!window.confirm('¿Borrar todas tus conversaciones guardadas? Tu cuenta seguirá activa.')) return;
    for (const conv of conversations) {
      fetch(`/api/familia/conversaciones/${encodeURIComponent(conv.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      }).catch(() => {});
    }
    const key = getConvStorageKey(session);
    if (key) {
      try { localStorage.removeItem(key); } catch {}
    }
    setConversations([]);
    setActiveConvId(null);
    setMessages([]);
    setAccountModalOpen(false);
    showToast('Historial de conversaciones borrado.');
  };

  // HU-25: Borrado definitivo de cuenta y conversaciones
  const handleDeleteFamilyAccount = async () => {
    if (!window.confirm('¿Eliminar tu cuenta y todas tus conversaciones guardadas de forma definitiva? Esta acción no se puede deshacer.')) {
      return;
    }
    try {
      await fetch('/api/familia/cuenta', { method: 'DELETE', credentials: 'include' });
    } catch {}
    const key = getConvStorageKey(session);
    if (key) {
      try { localStorage.removeItem(key); } catch {}
    }
    handleExitDemo();
    showToast('Tu cuenta y conversaciones fueron eliminadas.');
  };

  const autoResize = (el) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const cleanTextForSpeech = (text) =>
    String(text || '')
      .replace(/https?:\/\/\S+/gi, 'en el portal oficial')
      .replace(/Basado en:.*$/gim, '')
      .replace(/\s+/g, ' ')
      .trim();

  const speakMessage = (msgId, plainText) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const spoken = cleanTextForSpeech(plainText);
    if (!spoken) return;
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = 'es-CL';
    utter.rate = voiceModeRef.current ? 0.92 : 0.96;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utter);
  };

  const handleToggleSpeech = (msgId, plainText) => {
    if (!('speechSynthesis' in window)) {
      showToast('Tu navegador no admite lectura en voz alta.');
      return;
    }
    if (speakingId === msgId && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    speakMessage(msgId, plainText);
  };

  const stopVoiceConversation = () => {
    if (voiceRecRef.current) {
      try { voiceRecRef.current.stop(); } catch {}
      voiceRecRef.current = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setVoiceListening(false);
    setVoiceInterim('');
    setSpeakingId(null);
  };

  const handleToggleVoiceMode = () => {
    setVoiceMode((prev) => {
      const next = !prev;
      if (!next) {
        stopVoiceConversation();
        showToast('Modo conversación desactivado.');
      } else {
        showToast('Modo conversación activado: toca el botón grande para hablar.');
      }
      return next;
    });
  };

  const handleVoiceConversationTalk = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Tu navegador no admite reconocimiento de voz. Usa Chrome o Edge.');
      return;
    }
    // Si estaba leyendo en voz alta, detener la lectura y pasar a escuchar
    if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
    }
    // Si ya estaba escuchando, detener para enviar lo capturado
    if (voiceListening && voiceRecRef.current) {
      voiceRecRef.current.stop();
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'es-CL';
    rec.interimResults = true;
    rec.continuous = false;
    let finalTranscript = '';

    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const piece = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalTranscript += `${piece} `;
        else interim += piece;
      }
      setVoiceInterim((finalTranscript + interim).trim());
    };

    rec.onend = () => {
      setVoiceListening(false);
      voiceRecRef.current = null;
      const toSend = finalTranscript.trim();
      setVoiceInterim('');
      if (toSend) {
        sendQuery(toSend);
      }
    };

    rec.onerror = (e) => {
      setVoiceListening(false);
      setVoiceInterim('');
      voiceRecRef.current = null;
      if (e?.error !== 'aborted' && e?.error !== 'no-speech') {
        showToast('No pude escucharte bien. Intenta tocar el botón otra vez.');
      }
    };

    voiceRecRef.current = rec;
    setVoiceListening(true);
    setVoiceInterim('');
    rec.start();
  };

  const handleDictate = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'es-CL';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setInput((prev) => {
        const next = prev ? `${prev} ${transcript}` : transcript;
        requestAnimationFrame(() => autoResize(textareaRef.current));
        return next;
      });
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      showToast('No se pudo capturar el audio.');
    };
    recognitionRef.current = rec;
    setListening(true);
    showToast('Escuchando... habla tu pregunta.');
    rec.start();
  };

  useEffect(() => {
    fetch('/api/emergencia/contenidos')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && Array.isArray(d.canales) && d.guiones) {
          setEmergencyConfig(d);
        }
      })
      .catch(() => {
        // Respaldo offline activo desde contenidos_emergencia.json (RNF-02)
      });
  }, []);

  const emergencyViewModel = useMemo(
    () => buildEmergencyViewModel(emergencyConfig, emergencySubtype, emergencyContextGeo),
    [emergencyConfig, emergencySubtype, emergencyContextGeo]
  );

  const openSereneEmergency = (subtipo = 'general_rojo', contextoGeo = 'general', { autoNearby = false } = {}) => {
    setEmergencySubtype(subtipo);
    setEmergencyContextGeo(contextoGeo);
    setHelpOpen(true);
    if (autoNearby) {
      setNearbyOpen(true);
      setAutoLocateNearby(true);
    } else {
      setAutoLocateNearby(false);
    }
  };

  const buildGeoPlainSummary = (geoCard) => {
    const p = geoCard?.principales?.[0];
    const etq = geoCard?.etiqueta || 'CESFAM';
    if (!p) {
      return `Okey, aquí puedes activar tu ubicación o elegir tu comuna para ver el ${etq} más cercano en Google Maps. Recuerda que ante emergencias puedes llamar al 131 o 133.`;
    }
    const distTxt = p.distancia_km != null ? ` (a ${p.distancia_km.toFixed(1).replace('.', ',')} km)` : '';
    const mapsUrl = construirEnlaceComoLlegar(p);
    return `Okey, aquí está el ${etq} más cercano para lo que necesites. Recuerda que puedes acudir por emergencias o llamar al 131 si es urgente. ${p.nombre}${distTxt}, ${p.direccion}, ${p.comuna}. Google Maps: ${mapsUrl}`;
  };

  const buildGeoFallbackHtml = (geoCard) => {
    const p = geoCard?.principales?.[0];
    const etq = geoCard?.etiqueta || 'CESFAM';
    if (!p) {
      return renderMarkdownSafe(
        `Okey, activa tu ubicación o elige tu comuna para ver el **${etq}** más cercano en Google Maps. Recuerda que ante emergencias puedes llamar al **131** (SAMU) o **133** (Carabineros).`
      );
    }
    const distTxt = p.distancia_km != null ? ` (a ${p.distancia_km.toFixed(1).replace('.', ',')} km)` : '';
    const mapsUrl = construirEnlaceComoLlegar(p);
    const md =
      `Okey, aquí está el **${etq}** más cercano para lo que necesites. Recuerda que puedes acudir por emergencias o llamar al **131** / **133** si es urgente.\n\n` +
      `- **${p.nombre}**${distTxt} — ${p.direccion}, ${p.comuna}\n` +
      `- [Abrir en Google Maps](${mapsUrl})`;
    return renderMarkdownSafe(md);
  };

  const buildGeoSourceCard = (tipoPreferido) => {
    if (tipoPreferido === 'comisaria') {
      return {
        chunk_id: 'geoportal-carabineros',
        fuente: 'Geoportal IDE Chile — Carabineros',
        metadata_json: {
          titulo: 'Cuarteles de Carabineros de Chile (Geoportal IDE Chile)',
          pagina_o_articulo: 'Capa oficial WFS',
          url_fuente: 'https://www.geoportal.cl/',
        },
      };
    }
    if (tipoPreferido === 'servicio_proteccion') {
      return {
        chunk_id: 'mejor-ninez-regiones',
        fuente: 'Servicio de Protección Especializada (Mejor Niñez)',
        metadata_json: {
          titulo: 'Direcciones Regionales y OIRS — Servicio Nacional de Protección Especializada a la Niñez y Adolescencia',
          pagina_o_articulo: 'Atención en regiones',
          url_fuente: 'https://www.servicioproteccion.gob.cl/portal/Atencion-ciudadana/Atencion-en-regiones/',
        },
      };
    }
    return {
      chunk_id: 'deis-minsal-geo',
      fuente: 'DEIS MINSAL Chile',
      metadata_json: {
        titulo: 'Establecimientos de Salud Vigentes en Chile (DEIS — Ministerio de Salud)',
        pagina_o_articulo: 'Catálogo oficial local',
        url_fuente: 'https://datos.gob.cl/dataset/establecimientos-de-salud-vigentes',
      },
    };
  };

  const handleGeoCardResolved = (msgId, nextGeoData) => {
    const plain = buildGeoPlainSummary(nextGeoData);
    const html = buildGeoFallbackHtml(nextGeoData);
    setMessages((prev) => {
      const next = prev.map((m) =>
        m.id === msgId ? { ...m, geoCard: nextGeoData, plain, html } : m
      );
      if (activeConvId) {
        const firstUser = next.find((m) => m.role === 'user')?.text || 'Centro cercano';
        persistThread(activeConvId, next, firstUser);
      }
      return next;
    });
  };

  const resolveLocalGeoInChat = async (clean, geoIntent, convId, afterUser) => {
    let geoCard = {
      tipoPreferido: geoIntent.tipoPreferido,
      etiqueta: geoIntent.etiqueta,
      regionSlug: '',
      regionNombre: '',
      comuna: '',
      principales: [],
      urgenciaCercana: null,
      porUbicacion: false,
      requiereUbicacion: false,
      nota: '',
    };

    try {
      const idx = await cargarIndiceRegiones();
      const comunaMatch = buscarComunaEnIndice(clean, idx);

      if (comunaMatch) {
        const regData = await cargarEstablecimientosRegion(comunaMatch.region.slug);
        const { principales } = buscarEstablecimientoDirecto({
          registros: regData.registros || [],
          tipoPreferido: geoIntent.tipoPreferido,
          comunaFiltro: comunaMatch.comuna,
          limite: 3,
        });
        geoCard = {
          ...geoCard,
          regionSlug: comunaMatch.region.slug,
          regionNombre: regData.region || comunaMatch.region.nombre,
          comuna: comunaMatch.comuna,
          principales,
          requiereUbicacion: principales.length === 0,
        };
      } else {
        // Cálculo efímero 100 % en el navegador (PRI-13: 0 coordenadas al servidor)
        const geo = await obtenerUbicacionEfimeraNavegador(7000);
        if (geo.ok) {
          let lat = geo.lat;
          let lon = geo.lon;
          try {
            const geoData = await cargarRegistrosPorCoordenada(lat, lon, idx);
            const { principales, urgenciaCercana } = buscarEstablecimientoDirecto({
              registros: geoData.registrosCombinados,
              tipoPreferido: geoIntent.tipoPreferido,
              userLat: lat,
              userLon: lon,
              limite: 3,
            });
            geoCard = {
              ...geoCard,
              regionSlug: geoData.regionSlug,
              regionNombre: geoData.regionNombre,
              comuna: principales[0]?.comuna || '',
              principales,
              urgenciaCercana,
              porUbicacion: true,
              requiereUbicacion: principales.length === 0,
            };
          } finally {
            lat = null;
            lon = null;
          }
        } else {
          geoCard = {
            ...geoCard,
            requiereUbicacion: true,
            nota:
              geo.motivo === 'denied'
                ? 'Tu navegador tiene la ubicación desactivada. Puedes elegir tu comuna abajo o abrir Google Maps.'
                : '',
          };
        }
      }
    } catch {
      geoCard = {
        ...geoCard,
        requiereUbicacion: true,
        nota: 'Elige tu comuna abajo o abre directamente la búsqueda en Google Maps.',
      };
    }

    const plain = buildGeoPlainSummary(geoCard);
    const html = buildGeoFallbackHtml(geoCard);
    const assistantMsg = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      query: clean,
      html,
      plain,
      geoCard,
      nivel_semaforo: 'verde',
      fuentes: [buildGeoSourceCard(geoIntent.tipoPreferido)],
      rating: null,
    };

    const afterAssistant = [...afterUser, assistantMsg];
    setMessages(afterAssistant);
    persistThread(convId, afterAssistant, clean);
    if (voiceModeRef.current) {
      speakMessage(assistantMsg.id, plain);
    }
  };

  const sendQuery = async (queryText) => {
    const clean = queryText.trim();
    if (!clean || loading) return;

    setShowHomeView(false);
    setMobileMenuOpen(false);
    setFormError('');

    // Capa 1 determinista en cliente (< 10 ms): ante señal roja abre pantalla de emergencia
    // inmediatamente aunque el proveedor LLM o la red estén caídos (HU-57, RNF-02).
    const localRed = detectLocalRedSubtype(clean);
    if (localRed.isRed) {
      openSereneEmergency(localRed.subtipo, localRed.contextoGeo, { autoNearby: true });
    }

    // Construir historial multi-turno efímero (últimos 12 mensajes = 6 turnos completos, HU-05)
    const historial = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.role === 'user' ? m.text : m.plain,
      }));

    const convId = activeConvId || `conv-${Date.now()}`;
    if (!activeConvId) setActiveConvId(convId);

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: clean };
    const afterUser = [...messages, userMsg];
    setMessages(afterUser);
    persistThread(convId, afterUser, clean);
    setLoading(true);

    // En emergencia roja (violencia, abuso infantil, riesgo vital): NUNCA esperar LLM ni dar respuestas blandas.
    // Registramos el contador agregado anónimo en servidor (0 términos guardados, PRI-06) y mostramos
    // directamente Cuarteles de Carabineros (o Urgencias) cercanos + contacto 133 / 131 en el chat.
    if (localRed.isRed) {
      fetch('/api/query', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: clean, categoria: null, limite: 1, historial: [] }),
      }).catch(() => {});

      const emergencyGeoIntent =
        localRed.contextoGeo === 'delito'
          ? { esConsultaGeo: true, tipoPreferido: 'comisaria', etiqueta: 'comisaría de Carabineros', contexto: 'delito' }
          : { esConsultaGeo: true, tipoPreferido: 'urgencia', etiqueta: 'centro de urgencia', contexto: 'salud' };
      try {
        await resolveLocalGeoInChat(clean, emergencyGeoIntent, convId, afterUser);
      } finally {
        setLoading(false);
        textareaRef.current?.focus();
      }
      return;
    }

    // Consulta directa de centro cercano (CESFAM, SAPU, SAR, Hospital, Comisaría):
    // se resuelve 100 % en el navegador con catálogo oficial DEIS MINSAL + Google Maps (PRI-13).
    const geoIntent = !localRed.isRed ? detectarConsultaUbicacionCercana(clean) : { esConsultaGeo: false };
    if (geoIntent.esConsultaGeo) {
      try {
        await resolveLocalGeoInChat(clean, geoIntent, convId, afterUser);
      } finally {
        setLoading(false);
        textareaRef.current?.focus();
      }
      return;
    }

    try {
      const resp = await fetch('/api/query', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: clean,
          categoria: null,
          limite: 5,
          historial,
          perfil: session?.perfil
            ? {
                ...session.perfil,
                estilo_lectura: voiceModeRef.current ? 'muy_simple' : session.perfil.estilo_lectura,
              }
            : voiceModeRef.current
              ? { estilo_lectura: 'muy_simple' }
              : null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || data.detail || 'Error al procesar la consulta.');
      }

      const html = renderMarkdownSafe(data.respuesta);
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const plain = (tmp.textContent || tmp.innerText || '').trim();

      if (data.nivel_semaforo === 'rojo') {
        openSereneEmergency(
          data.subtipo_emergencia || 'general_rojo',
          data.emergencia?.contexto_geo || 'general',
          { autoNearby: true }
        );
      }

      const assistantMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        query: clean,
        html,
        plain,
        nivel_semaforo: data.nivel_semaforo || 'verde',
        fuentes: data.fuentes || [],
        rating: null,
      };
      const afterAssistant = [...afterUser, assistantMsg];
      setMessages(afterAssistant);
      persistThread(convId, afterAssistant, clean);

      if (voiceModeRef.current) {
        speakMessage(assistantMsg.id, plain);
      }
    } catch (err) {
      const errMsg = {
        id: `e-${Date.now()}`,
        role: 'error',
        detail: err?.message || 'Servicio no disponible',
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) {
      setFormError('Escribe una pregunta antes de enviar.');
      textareaRef.current?.focus();
      return;
    }
    const q = input;
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    sendQuery(q);
  };

  const handleNewChat = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingId(null);
    setActiveConvId(null);
    setMessages([]);
    setShowHomeView(false);
    setMobileMenuOpen(false);
    textareaRef.current?.focus();
    showToast('Nueva conversación lista.');
  };

  const openPuente = (q, plainAnswer) => {
    const cleanQ = stripBasicPii(q || 'Consulta sobre cuidado y acompañamiento.');
    const cleanA = stripBasicPii(plainAnswer || '').replace(/\s+/g, ' ').trim();
    const combined = `Hola equipo FAE, consulté al asistente sobre: "${cleanQ}". Puntos clave revisados: ${cleanA}`;
    const words = combined.split(/\s+/).filter(Boolean).slice(0, 115);
    setPuenteDraft(words.join(' ') + (combined.split(/\s+/).length > 115 ? '…' : ''));
    setPuenteOpen(true);
  };

  const handleCopyPuente = async () => {
    try {
      await navigator.clipboard.writeText(puenteDraft.trim());
      showToast('Resumen copiado al portapapeles.');
    } catch {
      showToast('Selecciona y copia el resumen manualmente.');
    }
    setPuenteOpen(false);
  };

  const handleSimulateCall = (number, service) => {
    setSimCallInfo({ number, service });
    showToast(`Llamada simulada al ${number} (sin marcación real).`);
  };

  const handleRate = (msgId, val) => {
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, rating: val } : m)));
    showToast(val === 'util' ? 'Gracias por tu valoración.' : 'Valoración anotada para revisión.');
  };

  const puenteWordCount = puenteDraft.trim().split(/\s+/).filter(Boolean).length;
  const isEmpty = messages.length === 0 || showHomeView;
  const hasPausedConversation = session?.mode === 'familia' && showHomeView && messages.length > 0;
  const stageSuggestions = useMemo(() => {
    if (session?.mode !== 'familia' || !session?.perfil?.tramo_edad) return [];
    const tramo = String(session.perfil.tramo_edad).trim();
    return STAGE_PILLS_BY_AGE[tramo] || [];
  }, [session]);
  const showOpenSidebarBtn = isMobile || sidebarCollapsed;

  const handleExitDemo = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portal: isAdminRoute ? 'admin' : 'familia' }),
    }).catch(() => {});
    clearLegacyGuestStorage();
    setSpeakingId(null);
    setActiveConvId(null);
    setMessages([]);
    setShowHomeView(false);
    setMobileMenuOpen(false);
    try { localStorage.removeItem(STORAGE_SESSION_KEY); } catch {}
    setSession(null);
  };

  return (
    <>
      {!authChecked ? (
        <div className="ed-gate" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <span className="spinner" aria-label="Verificando sesión..." />
        </div>
      ) : !session ? (
        isAdminRoute ? (
          <AdminLoginGate
            portalSlug={adminPortalSlug}
            require2fa={adminRequire2fa}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'sand' ? 'navy' : 'sand'))}
            onEnter={handleEnterSession}
            onOpenHelp={() => openSereneEmergency('general_rojo', 'general')}
          />
        ) : (
          <DemoAuthGate
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'sand' ? 'navy' : 'sand'))}
            onEnter={handleEnterSession}
            onOpenHelp={() => openSereneEmergency('general_rojo', 'general')}
          />
        )
      ) : isAdminRoute && session.mode === 'backoffice' ? (
        <BackofficePanel
          session={session}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'sand' ? 'navy' : 'sand'))}
          onOpenHelp={() => openSereneEmergency('general_rojo', 'general')}
          onLogout={handleExitDemo}
        />
      ) : isAdminRoute ? (
        <AdminLoginGate
          portalSlug={adminPortalSlug}
          require2fa={adminRequire2fa}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'sand' ? 'navy' : 'sand'))}
          onEnter={handleEnterSession}
          onOpenHelp={() => openSereneEmergency('general_rojo', 'general')}
        />
      ) : (
        <>
          <a href="#user-input" className="skip-link">Saltar al cuadro de consulta</a>

          <div className="app-layout">
        <aside
          id="sidebar"
          className={`sidebar${sidebarCollapsed ? ' collapsed' : ''}${mobileMenuOpen ? ' mobile-open' : ''}`}
          aria-label="Menú lateral de conversaciones y temas"
        >
          <div className="sidebar-top">
            <div className="sidebar-brand">
              <BrandLogo variant="dark" onGoHome={handleGoHome} />
            </div>
            <button
              type="button"
              className="side-icon-btn"
              title="Ocultar barra lateral"
              aria-label="Ocultar barra lateral"
              onClick={() => (isMobile ? setMobileMenuOpen(false) : setSidebarCollapsed(true))}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
            </button>
          </div>

          <div className="new-chat-wrap">
            <button type="button" className="new-chat-btn" onClick={handleNewChat}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
              <span>Nueva conversación</span>
            </button>
          </div>

          <div className="sidebar-scroll">
            <div className="sidebar-group">
              <p className="sidebar-heading">Temas frecuentes</p>
              {SIDEBAR_TOPICS.map((t) => (
                <button key={t.label} type="button" className="nav-item" onClick={() => sendQuery(t.query)}>
                  <TopicIcon type={t.icon} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <div className="sidebar-group">
              <p className="sidebar-heading">
                {session.mode === 'familia' ? 'Mis conversaciones' : 'Modo invitado'}
              </p>
              {session.mode !== 'familia' ? (
                <div>
                  <p className="recent-empty">
                    Sin cuenta no se guarda historial ni información. Crea una cuenta si deseas conservar tus conversaciones.
                  </p>
                  {messages.length > 0 && (
                    <button type="button" className="sidebar-mini-btn" onClick={handleClearGuestConversation}>
                      Limpiar pantalla
                    </button>
                  )}
                </div>
              ) : conversations.length === 0 ? (
                <p className="recent-empty">Tus conversaciones guardadas aparecerán aquí.</p>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`conv-row${activeConvId === conv.id ? ' active' : ''}`}
                  >
                    <button
                      type="button"
                      className="nav-item conv-open-btn"
                      onClick={() => handleOpenConversation(conv)}
                      title={conv.title}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                      <span>{conv.title}</span>
                    </button>
                    <button
                      type="button"
                      className="conv-del-btn"
                      aria-label={`Eliminar conversación ${conv.title}`}
                      title="Eliminar conversación"
                      onClick={(e) => handleDeleteConversation(e, conv.id)}
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="sidebar-footer">
            {session.mode === 'familia' ? (
              <button
                type="button"
                className="account-footer-card"
                onClick={() => setAccountModalOpen(true)}
                aria-label="Abrir configuración de cuenta y privacidad"
              >
                <span className="account-avatar" aria-hidden="true">
                  {(session.name || session.email || 'F').charAt(0).toUpperCase()}
                </span>
                <span className="account-info">
                  <strong>{session.name || 'Mi cuenta'}</strong>
                  <small>{session.perfil?.tramo_edad ? `Acogida · ${session.perfil.tramo_edad} años` : session.email}</small>
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>
              </button>
            ) : (
              <button type="button" className="session-pill-btn" onClick={handleExitDemo}>
                <span>Modo invitado</span>
                <span style={{ color: 'var(--tangerine-400)', fontWeight: 700 }}>Ingresar</span>
              </button>
            )}
            <div className="sidebar-org-note">
              Observatorio de Familias de Acogida · USS
            </div>
          </div>
        </aside>

        <div
          className={`sidebar-backdrop${mobileMenuOpen ? ' open' : ''}`}
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />

        <div className="stage">
          <header className="stage-header" role="banner">
            <div className="stage-left">
              {showOpenSidebarBtn && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Mostrar barra lateral"
                    aria-label="Mostrar barra lateral"
                    onClick={() => (isMobile ? setMobileMenuOpen(true) : setSidebarCollapsed(false))}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
                  </button>
                  <BrandLogo compact onGoHome={handleGoHome} />
                </>
              )}
              <button
                type="button"
                className={`btn-home-nav${isEmpty && !voiceMode ? ' active' : ''}`}
                aria-label="Ir a la pantalla de inicio"
                aria-current={isEmpty && !voiceMode ? 'page' : undefined}
                onClick={handleGoHome}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>
                <span>Inicio</span>
              </button>
            </div>

            <div className="stage-right">
              <button
                type="button"
                role="switch"
                aria-checked={voiceMode}
                className={`voice-switch${voiceMode ? ' on' : ''}`}
                title="Activa el modo conversación por voz para hablar y escuchar respuestas sin escribir"
                onClick={handleToggleVoiceMode}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                </svg>
                <span className="voice-switch-label">Modo conversación</span>
                <span className="voice-switch-track" aria-hidden="true">
                  <span className="voice-switch-thumb" />
                </span>
              </button>

              <div className="font-control" role="group" aria-label="Tamaño de letra">
                {[['md', 'A', 'Normal'], ['lg', 'A+', 'Grande'], ['xl', 'A++', 'Muy grande']].map(([sz, lbl, title]) => (
                  <button
                    key={sz}
                    type="button"
                    className="font-btn"
                    aria-pressed={fontSize === sz}
                    title={`Tamaño ${title.toLowerCase()}`}
                    onClick={() => setFontSize(sz)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="icon-btn"
                title="Cambiar entre modo Sand (día) y Navy (noche)"
                aria-label="Cambiar tema día o noche"
                onClick={() => setTheme((prev) => (prev === 'sand' ? 'navy' : 'sand'))}
              >
                {theme === 'sand' ? (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
                )}
              </button>

              <button
                type="button"
                className="btn btn-help"
                onClick={() => {
                  setSimCallInfo(null);
                  setHelpOpen(true);
                }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span>Ayuda <span className="hide-xs">131 / 132 / 133</span></span>
              </button>
            </div>
          </header>

          <main className={`stage-body${isEmpty && !voiceMode ? ' is-empty' : ''}${voiceMode ? ' is-voice' : ''}`} role="main">
            {voiceMode ? (
              <section className="voice-call-stage" aria-label="Modo conversación por voz">
                <div className="voice-call-top">
                  <span className="voice-call-badge">
                    <span className={`voice-call-dot${voiceListening ? ' listening' : speakingId ? ' speaking' : ''}`} aria-hidden="true" />
                    {loading
                      ? 'Buscando orientación...'
                      : voiceListening
                        ? 'Escuchando'
                        : speakingId
                          ? 'Hablando'
                          : 'Llamada de orientación activa'}
                  </span>
                </div>

                <div className="voice-call-center">
                  <button
                    type="button"
                    className={`voice-call-orb${voiceListening ? ' listening' : ''}${speakingId ? ' speaking' : ''}${loading ? ' thinking' : ''}`}
                    disabled={loading}
                    onClick={handleVoiceConversationTalk}
                    aria-label={voiceListening ? 'Detener y enviar pregunta' : 'Tocar para hablar'}
                  >
                    <span className="voice-call-ring ring-1" aria-hidden="true" />
                    <span className="voice-call-ring ring-2" aria-hidden="true" />
                    <span className="voice-call-core">
                      {loading ? (
                        <span className="spinner voice-call-spinner" aria-hidden="true" />
                      ) : (
                        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" y1="19" x2="12" y2="22" />
                        </svg>
                      )}
                    </span>
                  </button>

                  <h1 className="voice-call-status">
                    {loading
                      ? 'Un momento, estoy buscando la mejor orientación...'
                      : voiceListening
                        ? 'Te escucho, habla tranquilo/a'
                        : speakingId
                          ? 'Respondiendo en voz alta'
                          : 'Toca el círculo para hablar'}
                  </h1>

                  <p className="voice-call-caption" aria-live="polite">
                    {voiceInterim
                      ? `“${voiceInterim}”`
                      : (() => {
                          const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
                          if (lastAssistant) {
                            const txt = cleanTextForSpeech(lastAssistant.plain);
                            return txt.length > 260 ? `${txt.slice(0, 260)}…` : txt;
                          }
                          return 'Puedes preguntar como en una llamada: por ejemplo, «¿cómo calmar una pataleta?» o «¿cuáles son los requisitos para ser familia de acogida?»';
                        })()}
                  </p>
                </div>

                <div className="voice-call-controls">
                  {speakingId ? (
                    <button
                      type="button"
                      className="voice-ctrl-btn"
                      onClick={() => {
                        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
                        setSpeakingId(null);
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                      <span>Silenciar voz</span>
                    </button>
                  ) : (() => {
                    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
                    return lastAssistant ? (
                      <button
                        type="button"
                        className="voice-ctrl-btn"
                        onClick={() => speakMessage(lastAssistant.id, lastAssistant.plain)}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                        <span>Repetir respuesta</span>
                      </button>
                    ) : null;
                  })()}

                  <button
                    type="button"
                    className="voice-ctrl-btn voice-ctrl-end"
                    onClick={handleToggleVoiceMode}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                    <span>Volver al chat escrito</span>
                  </button>
                </div>

                <p className="voice-call-footnote">
                  Todo lo que converses aquí queda guardado en el chat escrito con sus fuentes verificables.
                </p>
              </section>
            ) : (
              <>
            <div className="empty-hero">
              {hasPausedConversation && (
                <div className="resume-conv-banner" role="region" aria-label="Conversación en curso">
                  <span>Tu conversación sigue guardada ({messages.filter((m) => m.role === 'user').length} {messages.filter((m) => m.role === 'user').length === 1 ? 'pregunta' : 'preguntas'}).</span>
                  <button type="button" className="btn btn-resume-conv" onClick={handleReturnToConversation}>
                    Volver a mi conversación
                  </button>
                </div>
              )}
              <h1 className="hero-title">{greeting}</h1>
              <p className="hero-sub">
                Cuéntanos qué duda o situación estás viviendo hoy en el acogimiento. Responderemos en lenguaje claro y respaldado en guías oficiales.
              </p>
              {stageSuggestions.length > 0 && (
                <div className="stage-suggestions" aria-label="Sugerencias para tu etapa">
                  <span className="stage-sugg-label">Sugerido para tu etapa:</span>
                  {stageSuggestions.map((s) => (
                    <button key={s.label} type="button" className="pill-chip pill-stage" onClick={() => sendQuery(s.query)}>
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <section ref={chatStreamRef} className="chat-stream" tabIndex={-1} aria-label="Conversación" aria-live="polite">
              <div className="chat-inner">
                {messages.map((msg, idx) => {
                  const isLastAssistant = msg.role === 'assistant' && idx === messages.length - 1;
                  if (msg.role === 'user') {
                    return (
                      <article key={msg.id} className="msg msg-user">
                        <div className="msg-bubble"><p>{msg.text}</p></div>
                      </article>
                    );
                  }
                  if (msg.role === 'error') {
                    return (
                      <article key={msg.id} className="msg msg-agent">
                        <div className="error-notice">
                          <strong>No fue posible conectar con el servicio de respuestas.</strong>
                          <p style={{ margin: '6px 0 0' }}>Los canales de ayuda inmediata <strong>131 y 133</strong> siguen activos en el botón superior.</p>
                          <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Detalle: {msg.detail}</p>
                        </div>
                      </article>
                    );
                  }
                  return (
                    <article
                      key={msg.id}
                      ref={isLastAssistant ? lastAssistantRef : null}
                      className="msg msg-agent"
                    >
                      <div className="msg-agent-row">
                        <div className="agent-avatar" aria-hidden="true">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>
                        </div>
                        <div className="agent-content">
                          {msg.geoCard ? (
                            <ChatGeoCard
                              initialData={msg.geoCard}
                              onResolved={(nextData) => handleGeoCardResolved(msg.id, nextData)}
                            />
                          ) : (
                            <div className="prose" dangerouslySetInnerHTML={{ __html: msg.html }} />
                          )}
                          <div className="msg-actions">
                            <button
                              type="button"
                              className={`act-btn${speakingId === msg.id ? ' active' : ''}`}
                              onClick={() => handleToggleSpeech(msg.id, msg.plain)}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                              <span>{speakingId === msg.id ? 'Detener' : 'Escuchar'}</span>
                            </button>
                            <button type="button" className="act-btn" onClick={() => openPuente(msg.query, msg.plain)}>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                              <span>Resumen para la dupla</span>
                            </button>
                            {!msg.geoCard && msg.fuentes.length > 0 && (
                              <button
                                type="button"
                                className="act-btn"
                                disabled={loading}
                                onClick={() => sendQuery('¿Qué manuales, guías o información más detallada tienes sobre este tema?')}
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                                <span>Ver manuales y profundizar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className={`act-btn${msg.rating === 'util' ? ' active' : ''}`}
                              onClick={() => handleRate(msg.id, 'util')}
                            >
                              Útil
                            </button>
                            <button
                              type="button"
                              className={`act-btn${msg.rating === 'no_util' ? ' active' : ''}`}
                              onClick={() => handleRate(msg.id, 'no_util')}
                            >
                              No útil
                            </button>
                          </div>

                          {msg.fuentes.length > 0 && (
                            <details className="sources-details">
                              <summary className="sources-summary">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                                <span>Fuentes</span>
                              </summary>
                              <div className="sources-list">
                                {msg.fuentes.map((f, idx) => {
                                  const m = f.metadata_json || {};
                                  const titulo = m.titulo || f.fuente || 'Fuente documental FAE';
                                  const pag = m.pagina_o_articulo || 's/p';
                                  const url = m.url_fuente || '';
                                  return (
                                    <div key={`${f.chunk_id}-${idx}`} className="source-card">
                                      <div className="source-top">
                                        <span className="source-tag">Fuente {idx + 1}</span>
                                        {String(m.idioma || '').toLowerCase() === 'en' && (
                                          <span className="source-score">Original en inglés</span>
                                        )}
                                      </div>
                                      <p className="source-title">{titulo} ({pag})</p>
                                      {url ? (
                                        <a className="source-link" href={url} target="_blank" rel="noopener noreferrer">{url}</a>
                                      ) : (
                                        <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                                          Referencia bibliográfica validada (sin enlace externo directo)
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </details>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}

                {loading && (
                  <div className="loading-row">
                    <span className="spinner" aria-hidden="true" />
                    <span>Consultando fuentes verificadas...</span>
                  </div>
                )}
              </div>
            </section>

            <div className="composer-dock">
              <form className="composer-box" onSubmit={handleSubmit} noValidate>
                <label htmlFor="user-input" className="skip-link">Pregunta al Asistente FAE</label>
                <textarea
                  ref={textareaRef}
                  id="user-input"
                  className="composer-input"
                  rows={1}
                  maxLength={2000}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    autoResize(e.target);
                    if (formError) setFormError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit(e);
                    }
                  }}
                  placeholder={
                    isMobile
                      ? 'Escribe tu duda o consulta aquí...'
                      : 'Cuéntanos tu duda o situación (ej. cómo calmar una pataleta, CESFAM cercano, requisitos FAE)...'
                  }
                  required
                />

                <div className="composer-bar">
                  <div className="composer-tools-left">
                    <span className="composer-hint" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', paddingLeft: 2 }}>
                      Búsqueda en todo el corpus validado
                    </span>
                  </div>

                  <div className="composer-tools-right">
                    {supportsDictation && (
                      <button
                        type="button"
                        className="composer-icon-btn"
                        title="Dictar con micrófono"
                        aria-label="Dictar pregunta por voz"
                        style={listening ? { color: 'var(--danger)' } : undefined}
                        onClick={handleDictate}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
                      </button>
                    )}

                    <button type="submit" className="send-circle-btn" disabled={loading} aria-label="Enviar consulta" title="Enviar consulta">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
                    </button>
                  </div>
                </div>
              </form>

              {formError && <p className="form-error visible" role="alert">{formError}</p>}

              <div className="suggestion-pills" aria-label="Sugerencias rápidas">
                {QUICK_PILLS.map((p) => (
                  <button key={p.label} type="button" className="pill-chip" onClick={() => sendQuery(p.query)}>
                    {p.label}
                  </button>
                ))}
              </div>

              <p className="composer-disclaimer">
                Orientación informativa basada en fuentes validadas · No reemplaza a tu dupla psicosocial ni entrega diagnóstico médico o asesoría legal · No ingreses nombre, RUT ni dirección del NNA.
              </p>
            </div>
              </>
            )}
          </main>
        </div>
      </div>
        </>
      )}

      {/* Pantalla dedicada de emergencia serena (< 1 s, sin LLM, HU-57, RNF-02) */}
      {helpOpen && (
        <EmergencyScreen
          viewModel={emergencyViewModel}
          session={session}
          onClose={() => {
            setHelpOpen(false);
            setNearbyOpen(false);
            setAutoLocateNearby(false);
          }}
          onOpenPuente={() => {
            setHelpOpen(false);
            setNearbyOpen(false);
            setAutoLocateNearby(false);
            openPuente(
              'Situación urgente consultada en el asistente',
              'Necesito orientación y acompañamiento de mi dupla psicosocial.'
            );
          }}
          onOpenNearby={(ctx) => {
            setEmergencyContextGeo(ctx || 'general');
            setNearbyOpen(true);
          }}
          nearbySlot={
            nearbyOpen ? (
              <NearbyHelpPanel
                radioKm={emergencyViewModel.radioKm}
                contexto={emergencyContextGeo}
                autoLocate={autoLocateNearby}
                onClose={() => {
                  setNearbyOpen(false);
                  setAutoLocateNearby(false);
                }}
              />
            ) : null
          }
        />
      )}

      {/* Modal Mi cuenta y privacidad (HU-24, HU-25, HU-27, PRI-04) */}
      {session?.mode === 'familia' && (
        <div
          className={`modal-backdrop${accountModalOpen ? ' open' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
          onClick={(e) => { if (e.target === e.currentTarget) setAccountModalOpen(false); }}
        >
          <div className="modal-panel account-modal-panel">
            <div className="modal-head">
              <div>
                <h2 id="account-modal-title" className="modal-title">Mi cuenta y privacidad</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--ink-2)' }}>
                  {session.name} · {session.email}
                </p>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setAccountModalOpen(false)}>
                Cerrar
              </button>
            </div>

            <div className="account-modal-section">
              <h3 className="account-section-title">Preferencias de orientación</h3>
              <div className="account-prefs-grid">
                <label className="ed-field">
                  <span>Edad del niño/a de acogida (opcional)</span>
                  <select
                    className="nearby-select"
                    value={session.perfil?.tramo_edad || ''}
                    onChange={(e) => handleUpdateFamilyPrefs({ tramoEdad: e.target.value })}
                  >
                    <option value="">Sin especificar</option>
                    <option value="0-2">0 a 2 años</option>
                    <option value="3-5">3 a 5 años</option>
                    <option value="6-11">6 a 11 años</option>
                    <option value="12-17">12 a 17 años</option>
                  </select>
                </label>

                <label className="ed-field">
                  <span>Estilo de respuestas</span>
                  <select
                    className="nearby-select"
                    value={session.perfil?.estilo_lectura || 'claro'}
                    onChange={(e) => handleUpdateFamilyPrefs({ estiloLectura: e.target.value })}
                  >
                    <option value="claro">Claro y equilibrado</option>
                    <option value="muy_simple">Muy simple y breve</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="account-modal-section">
              <h3 className="account-section-title">Privacidad y datos (Ley 21.719)</h3>
              <p className="account-privacy-copy">
                Tus conversaciones se guardan cifradas por 90 días y se eliminan automáticamente al vencer. Ningún administrador ni dupla puede leerlas.
              </p>
              <div className="account-actions-row">
                <button type="button" className="btn btn-secondary" onClick={handleDownloadFamilyData}>
                  Descargar mis conversaciones
                </button>
                {conversations.length > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={handleClearAllFamilyChats}>
                    Vaciar historial
                  </button>
                )}
              </div>
            </div>

            <details className="account-danger-zone">
              <summary>Eliminar cuenta definitivamente</summary>
              <p>
                Esto borra tu cuenta y todas tus conversaciones guardadas de forma permanente e irreversible.
              </p>
              <button type="button" className="btn btn-help" onClick={handleDeleteFamilyAccount}>
                Eliminar mi cuenta y chats
              </button>
            </details>

            <div className="account-modal-foot">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setAccountModalOpen(false);
                  handleExitDemo();
                }}
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Puente a la Dupla Modal */}
      <div
        className={`modal-backdrop${puenteOpen ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="puente-modal-title"
        onClick={(e) => { if (e.target === e.currentTarget) setPuenteOpen(false); }}
      >
        <div className="modal-panel">
          <div className="modal-head">
            <div>
              <h2 id="puente-modal-title" className="modal-title">Resumen para compartir con tu dupla</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--ink-2)' }}>
                Revisa y edita este borrador antes de copiarlo. El asistente nunca envía mensajes por su cuenta ni guarda este texto.
              </p>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setPuenteOpen(false)} aria-label="Cerrar resumen">Cerrar</button>
          </div>

          <label htmlFor="puente-text" style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBottom: 8 }}>
            Borrador editable (máximo 120 palabras, sin datos identificatorios)
          </label>
          <textarea
            id="puente-text"
            className="puente-textarea"
            value={puenteDraft}
            onChange={(e) => setPuenteDraft(e.target.value)}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', color: puenteWordCount > 120 ? 'var(--danger)' : 'var(--ink-muted)' }}>
              {puenteWordCount} / 120 palabras
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setPuenteOpen(false)}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={handleCopyPuente}>Copiar resumen</button>
            </div>
          </div>
        </div>
      </div>

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
}
