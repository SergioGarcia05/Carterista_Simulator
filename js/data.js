// Datos de configuración del simulador de carterista "Manos de Seda"

export const LOCATIONS = [
  {
    id: 'metro',
    name: 'Metro Línea 1',
    subtitle: 'Hora punta · Turistas y viajeros',
    unlockCost: 0,
    crowdCount: 11,
    policeCount: 1,
    ambientEventName: '🚇 ¡Tren entrando! El estruendo oculta tus ruidos.',
    ambientEventIcon: '🚇',
    ambientInterval: 18,
    lootMultiplier: 1.0,
    dangerLevel: 1,
    theme: {
      floor: '#141b26',
      tile: '#1b2433',
      accent: '#2ec4b6',
      stripe: '#e5b842'
    }
  },
  {
    id: 'rastro',
    name: 'Mercadillo El Rastro',
    subtitle: 'Puestos apretados · Mucha distracción',
    unlockCost: 220,
    crowdCount: 14,
    policeCount: 2,
    ambientEventName: '📣 ¡Oferta del vendedor! Todos miran al puesto.',
    ambientEventIcon: '📣',
    ambientInterval: 20,
    lootMultiplier: 1.35,
    dangerLevel: 2,
    theme: {
      floor: '#1b1713',
      tile: '#26201a',
      accent: '#f59e0b',
      stripe: '#ef4444'
    }
  },
  {
    id: 'finance',
    name: 'Distrito Financiero',
    subtitle: 'Ejecutivos con relojes y tarjetas Black',
    unlockCost: 650,
    crowdCount: 12,
    policeCount: 2,
    ambientEventName: '🌧️ Lluvia repentina · Paraguas bloquean la vista.',
    ambientEventIcon: '🌧️',
    ambientInterval: 22,
    lootMultiplier: 1.85,
    dangerLevel: 3,
    theme: {
      floor: '#101720',
      tile: '#172230',
      accent: '#60a5fa',
      stripe: '#38bdf8'
    }
  },
  {
    id: 'opera',
    name: 'Gala de la Ópera',
    subtitle: 'Alta sociedad · Joyas y seguridad privada',
    unlockCost: 1500,
    crowdCount: 11,
    policeCount: 3,
    ambientEventName: '🎻 ¡Crescendo de orquesta! Silencio acústico.',
    ambientEventIcon: '🎻',
    ambientInterval: 20,
    lootMultiplier: 2.5,
    dangerLevel: 4,
    theme: {
      floor: '#1c1018',
      tile: '#2a1623',
      accent: '#e5b842',
      stripe: '#c026d3'
    }
  },
  {
    id: 'airport',
    name: 'Terminal Internacional',
    subtitle: 'Pasaportes, divisas y patrullas rápidas',
    unlockCost: 3200,
    crowdCount: 15,
    policeCount: 4,
    ambientEventName: '📢 ¡Última llamada de embarque! Prisas por todos lados.',
    ambientEventIcon: '✈️',
    ambientInterval: 17,
    lootMultiplier: 3.3,
    dangerLevel: 5,
    theme: {
      floor: '#0f1922',
      tile: '#162533',
      accent: '#2ec4b6',
      stripe: '#a3e635'
    }
  }
];

export const NPC_TYPES = {
  tourist: {
    id: 'tourist',
    name: 'Turista Distraído',
    avatar: '🧳',
    color: '#38bdf8',
    speed: 48,
    turnFreq: 5.5,
    visionRange: 115,
    visionAngle: 1.05,
    pocketStyle: 'Mochila abierta',
    difficulty: 1,
    lootPool: ['camera', 'cash_small', 'passport', 'sunglasses']
  },
  hipster: {
    id: 'hipster',
    name: 'Joven con Cascos',
    avatar: '🎧',
    color: '#a78bfa',
    speed: 62,
    turnFreq: 6.2,
    visionRange: 100,
    visionAngle: 0.9,
    pocketStyle: 'Bolsillo vaquero',
    difficulty: 1.15,
    lootPool: ['smartphone', 'cash_small', 'earbuds', 'wallet']
  },
  elder: {
    id: 'elder',
    name: 'Señora Desconfiada',
    avatar: '👜',
    color: '#f472b6',
    speed: 38,
    turnFreq: 3.3,
    visionRange: 135,
    visionAngle: 1.35,
    pocketStyle: 'Bolso con broche',
    difficulty: 1.35,
    lootPool: ['brooch', 'wallet', 'cash_med', 'perfume']
  },
  exec: {
    id: 'exec',
    name: 'Ejecutivo con Prisa',
    avatar: '💼',
    color: '#fbbf24',
    speed: 78,
    turnFreq: 4.0,
    visionRange: 130,
    visionAngle: 1.15,
    pocketStyle: 'Chaqueta interior',
    difficulty: 1.6,
    lootPool: ['watch_gold', 'black_card', 'smartphone', 'cash_big']
  },
  vip: {
    id: 'vip',
    name: 'Magnate VIP',
    avatar: '🎩',
    color: '#e5b842',
    speed: 50,
    turnFreq: 3.1,
    visionRange: 148,
    visionAngle: 1.4,
    pocketStyle: 'Maletín blindado',
    difficulty: 2.0,
    lootPool: ['diamond_ring', 'watch_luxury', 'black_card', 'car_key']
  }
};

export const LOOT_ITEMS = {
  cash_small: { id: 'cash_small', name: 'Billetes sueltos', icon: '💵', baseValue: 35, rarity: 'Común' },
  sunglasses: { id: 'sunglasses', name: 'Gafas de marca', icon: '🕶️', baseValue: 48, rarity: 'Común' },
  earbuds: { id: 'earbuds', name: 'Auriculares Pro', icon: '🎧', baseValue: 65, rarity: 'Común' },
  wallet: { id: 'wallet', name: 'Cartera de piel', icon: '👛', baseValue: 85, rarity: 'Común' },
  cash_med: { id: 'cash_med', name: 'Fajo de 50€', icon: '💶', baseValue: 110, rarity: 'Poco común' },
  camera: { id: 'camera', name: 'Cámara compacta', icon: '📷', baseValue: 130, rarity: 'Poco común' },
  perfume: { id: 'perfume', name: 'Frasco de lujo', icon: '🧴', baseValue: 120, rarity: 'Poco común' },
  smartphone: { id: 'smartphone', name: 'Móvil de alta gama', icon: '📱', baseValue: 175, rarity: 'Raro' },
  passport: { id: 'passport', name: 'Pasaporte extranjero', icon: '🛂', baseValue: 190, rarity: 'Raro' },
  brooch: { id: 'brooch', name: 'Broche antiguo', icon: '📿', baseValue: 220, rarity: 'Raro' },
  cash_big: { id: 'cash_big', name: 'Sobre confidencial', icon: '✉️', baseValue: 260, rarity: 'Épico' },
  watch_gold: { id: 'watch_gold', name: 'Reloj cronógrafo', icon: '⌚', baseValue: 320, rarity: 'Épico' },
  black_card: { id: 'black_card', name: 'Tarjeta Black', icon: '💳', baseValue: 380, rarity: 'Épico' },
  car_key: { id: 'car_key', name: 'Llave de deportivo', icon: '🔑', baseValue: 450, rarity: 'Legendario' },
  watch_luxury: { id: 'watch_luxury', name: 'Reloj suizo', icon: '⏱️', baseValue: 540, rarity: 'Legendario' },
  diamond_ring: { id: 'diamond_ring', name: 'Anillo de diamante', icon: '💍', baseValue: 680, rarity: 'Legendario' }
};

export const UPGRADES = [
  {
    id: 'steady_fingers',
    name: 'Dedos Ágiles',
    icon: '🖐️',
    desc: 'Te permite mover la mano más rápido dentro del bolsillo sin generar ruido.',
    maxLevel: 5,
    baseCost: 90,
    costScale: 1.75
  },
  {
    id: 'silk_gloves',
    name: 'Guantes de Seda',
    icon: '🧤',
    desc: 'Reduce el ruido al rozar cremalleras, bordes y llaves.',
    maxLevel: 5,
    baseCost: 110,
    costScale: 1.8
  },
  {
    id: 'clinical_eye',
    name: 'Ojo Clínico',
    icon: '👁️',
    desc: 'Amplía el radio de detección y te avisa antes de que la víctima gire la cabeza.',
    maxLevel: 4,
    baseCost: 130,
    costScale: 1.85
  },
  {
    id: 'silent_steps',
    name: 'Zapatillas Sigilosas',
    icon: '👟',
    desc: 'Aumenta tu velocidad al acechar entre la multitud y facilita escapar de la policía.',
    maxLevel: 5,
    baseCost: 100,
    costScale: 1.7
  },
  {
    id: 'big_bag',
    name: 'Mochila de Doble Fondo',
    icon: '🎒',
    desc: 'Amplía la capacidad de botín que puedes llevar antes de pasar por el Perista.',
    maxLevel: 4,
    baseCost: 140,
    costScale: 1.9
  }
];

export const GADGETS = [
  {
    id: 'decoys',
    name: 'Moneda Señuelo',
    icon: '🪙',
    desc: 'Distrae a una víctima cercana en la calle o reinicia su alerta dentro del bolsillo.',
    cost: 35,
    maxStock: 6
  },
  {
    id: 'blades',
    name: 'Cuchilla de Sastre',
    icon: '✂️',
    desc: 'Abre la boca del bolsillo al instante y elimina obstáculos dentro.',
    cost: 60,
    maxStock: 4
  },
  {
    id: 'silks',
    name: 'Polvo de Talco',
    icon: '✨',
    desc: 'Reduce a la mitad la fricción y el ruido durante 5 segundos en el bolsillo.',
    cost: 55,
    maxStock: 4
  }
];

export const ACHIEVEMENTS = [
  { id: 'first_steal', name: 'Primer Guante', desc: 'Completa tu primer robo limpio.', icon: '🧤', check: (s) => s.stats.totalStolen >= 1 },
  { id: 'streak_5', name: 'Fantasma Urbano', desc: 'Encadena 5 robos seguidos sin alertas.', icon: '👻', check: (s) => s.stats.bestStreak >= 5 },
  { id: 'rich_1000', name: 'Bolsillos Llenos', desc: 'Acumula 1.000 € en ganancias totales.', icon: '💰', check: (s) => s.stats.totalEarned >= 1000 },
  { id: 'escape_artist', name: 'Escapista', desc: 'Huye de la policía tras ser descubierto.', icon: '🏃', check: (s) => s.stats.escapes >= 1 },
  { id: 'legendary_loot', name: 'Pieza de Museo', desc: 'Sustrae un objeto Legendario.', icon: '💎', check: (s) => s.stats.legendaryCount >= 1 },
  { id: 'unlock_all', name: 'Rey de la Ciudad', desc: 'Desbloquea todas las zonas de golpe.', icon: '👑', check: (s) => s.unlockedLocations.length >= LOCATIONS.length }
];
