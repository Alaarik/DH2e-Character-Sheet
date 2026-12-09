import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ChannelSearchSelect from '../components/ChannelSearchSelect';

interface NpcApByLocation {
  head: number;
  body: number;
  leftArm: number;
  rightArm: number;
  leftLeg: number;
  rightLeg: number;
}

interface Combatant {
  id: string;
  name: string;
  userId?: string;
  characterName?: string;
  isNpc: boolean;
  isAlly?: boolean;
  hidden?: boolean;
  canCrit?: boolean;
  group?: string;
  totalInit: number;
  conditions: string[];
  woundsCurrent?: number;
  woundsMax?: number;
  healthBadge?: string | null;
  ap?: number;
  apByLocation?: NpcApByLocation;
  primitiveArmor?: boolean;
  traitAp?: number;
  tb?: number;
  unnaturalT?: number;
  unnaturalStats?: Record<string, number>;
  daemonic?: number;
  hasUndying?: boolean;
  stats?: Record<string, number>;
  weapons?: string[];
}

interface TurnSlot {
  slotKey: string;
  isGroup: boolean;
  groupName?: string;
  totalInit: number;
  allHidden: boolean;
  memberIds: string[];
}

interface EncounterData {
  channelId: string;
  channelName: string;
  isThread?: boolean;
  parentChannelId?: string;
  parentChannelName?: string;
  guildName: string;
  title: string;
  round: number;
  combatStarted: boolean;
  activeSlotKey: string | null;
  startedBy: string;
  updatedAt: number;
  hasUnresolvedTies: boolean;
  combatants: Combatant[];
  turnSlots: TurnSlot[];
}

interface NpcTemplate {
  id: string;
  name: string;
  ownerId: string;
  agility: number;
  wounds: number;
  ap: number;
  apByLocation?: NpcApByLocation;
  primitiveArmor?: boolean;
  traitAp?: number;
  tb: number;
  unnaturalT?: number;
  unnaturalStats?: Record<string, number>;
  daemonic?: number;
  hasUndying?: boolean;
  canCrit?: boolean;
  hidden?: boolean;
  weapons: string[];
  stats: Record<string, number>;
  notes?: string;
}

interface SavedPreset {
  id: string;
  name: string;
  ownerId: string;
  combatants: Combatant[];
  updatedAt: number;
}

interface ConditionDef {
  id: string;
  name: string;
  emoji: string;
  shortEffect: string;
}

interface ArmoryWeapon {
  name: string;
  category: 'Melee' | 'Ranged';
  damage: string;
  pen: number;
  type: string;
  range: string;
  rof?: string;
  qualities: string[];
}

interface DiscordChannel {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
}

interface PresetBuilderEntry {
  key: string;
  templateId: string;
  name: string;
  count: number;
  groupRoll: boolean;
  hidden: boolean;
  surprised: boolean;
}

interface Props {
  toast: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    info: (msg: string) => void;
  };
}

const STAT_KEYS = ['WS', 'BS', 'S', 'T', 'AG', 'INT', 'PER', 'WP', 'FEL'] as const;

const AP_LOCATIONS: readonly { key: keyof NpcApByLocation; label: string }[] = [
  { key: 'head', label: 'Head' },
  { key: 'body', label: 'Body' },
  { key: 'leftArm', label: 'L.Arm' },
  { key: 'rightArm', label: 'R.Arm' },
  { key: 'leftLeg', label: 'L.Leg' },
  { key: 'rightLeg', label: 'R.Leg' },
] as const;

function uniformApByLocation(val: number): NpcApByLocation {
  const n = Math.max(0, Math.trunc(Number(val) || 0));
  return { head: n, body: n, leftArm: n, rightArm: n, leftLeg: n, rightLeg: n };
}

function formatApSummary(ap?: number, apByLocation?: NpcApByLocation): string {
  if (!apByLocation) return `${ap ?? 0}`;
  const vals = [apByLocation.head, apByLocation.body, apByLocation.leftArm, apByLocation.rightArm, apByLocation.leftLeg, apByLocation.rightLeg];
  if (vals.every(v => v === vals[0])) return `${vals[0]}`;
  const arms = apByLocation.leftArm === apByLocation.rightArm
    ? `A:${apByLocation.leftArm}`
    : `LA:${apByLocation.leftArm}/RA:${apByLocation.rightArm}`;
  const legs = apByLocation.leftLeg === apByLocation.rightLeg
    ? `L:${apByLocation.leftLeg}`
    : `LL:${apByLocation.leftLeg}/RL:${apByLocation.rightLeg}`;
  return `H:${apByLocation.head} B:${apByLocation.body} ${arms} ${legs}`;
}

function formatUnnaturalSummary(unnaturalStats?: Record<string, number>, unnaturalT?: number): string {
  const entries: string[] = [];
  for (const k of STAT_KEYS) {
    const v = Number(unnaturalStats?.[k] ?? (k === 'T' ? unnaturalT : 0)) || 0;
    if (v > 0) entries.push(`${k}+${v}`);
  }
  return entries.length > 0 ? ` · Unnat(${entries.join(', ')})` : '';
}

function emptyTemplateDraft(): Partial<NpcTemplate> & {
  name: string;
  stats: Record<string, number>;
  unnaturalStats: Record<string, number>;
  apByLocation: NpcApByLocation;
  weapons: string[];
} {
  return {
    name: '',
    agility: 30,
    wounds: 10,
    ap: 2,
    apByLocation: uniformApByLocation(2),
    primitiveArmor: false,
    traitAp: 0,
    tb: 3,
    unnaturalT: 0,
    unnaturalStats: { WS: 0, BS: 0, S: 0, T: 0, AG: 0, INT: 0, PER: 0, WP: 0, FEL: 0 },
    daemonic: 0,
    hasUndying: false,
    canCrit: false,
    hidden: false,
    weapons: [],
    stats: { WS: 30, BS: 30, S: 30, T: 30, AG: 30, INT: 30, PER: 30, WP: 30, FEL: 30 },
    notes: '',
  };
}

export default function CombatConsole({ toast }: Props) {
  const [tab, setTab] = useState<'live' | 'bestiary' | 'presets'>('live');
  const [loading, setLoading] = useState(true);
  const [botOnline, setBotOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mutationEpochRef = useRef(0);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  const [defaultChannelId, setDefaultChannelId] = useState<string>('');
  const [encounters, setEncounters] = useState<EncounterData[]>([]);
  const [presets, setPresets] = useState<SavedPreset[]>([]);
  const [templates, setTemplates] = useState<NpcTemplate[]>([]);
  const [conditions, setConditions] = useState<ConditionDef[]>([]);
  const [weapons, setWeapons] = useState<ArmoryWeapon[]>([]);

  // Live tab state
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [showStartPanel, setShowStartPanel] = useState(false);
  const [startChannelId, setStartChannelId] = useState<string>('');
  const [startTitle, setStartTitle] = useState<string>('');
  const [startPresetId, setStartPresetId] = useState<string>('');
  const [startRerollInit, setStartRerollInit] = useState<boolean>(false);
  const [startUseThread, setStartUseThread] = useState<boolean>(true);
  const [confirmEndChannelId, setConfirmEndChannelId] = useState<string | null>(null);
  const [savePresetName, setSavePresetName] = useState<string>('');
  const [showSavePresetInput, setShowSavePresetInput] = useState(false);

  // Quick-spawn state
  const [spawnTplId, setSpawnTplId] = useState<string>('');
  const [spawnName, setSpawnName] = useState<string>('');
  const [spawnCount, setSpawnCount] = useState<number>(1);
  const [spawnGroupRoll, setSpawnGroupRoll] = useState<boolean>(true);
  const [spawnHidden, setSpawnHidden] = useState<boolean>(false);
  const [spawnSurprised, setSpawnSurprised] = useState<boolean>(false);

  // Per-combatant inline damage & roll drawer
  const [dmgInputs, setDmgInputs] = useState<Record<string, string>>({});
  const [rollDrawerNpcId, setRollDrawerNpcId] = useState<string | null>(null);
  const [rollMode, setRollMode] = useState<'attack' | 'test'>('attack');
  const [rollWeapon, setRollWeapon] = useState<string>('');
  const [rollTarget, setRollTarget] = useState<string>('');
  const [rollAction, setRollAction] = useState<string>('');
  const [rollRange, setRollRange] = useState<string>('');
  const [rollSkill, setRollSkill] = useState<string>('WS');
  const [rollMod, setRollMod] = useState<number>(0);

  // Bestiary editor state
  const [tplDraft, setTplDraft] = useState(emptyTemplateDraft());
  const [weaponSearch, setWeaponSearch] = useState('');

  // Encounter Preset Builder state
  const [builderName, setBuilderName] = useState('');
  const [builderEntries, setBuilderEntries] = useState<PresetBuilderEntry[]>([]);
  const [builderTplId, setBuilderTplId] = useState('');
  const [builderEntryName, setBuilderEntryName] = useState('');
  const [builderEntryCount, setBuilderEntryCount] = useState(1);
  const [builderGroupRoll, setBuilderGroupRoll] = useState(true);
  const [builderHidden, setBuilderHidden] = useState(false);
  const [builderSurprised, setBuilderSurprised] = useState(false);
  const [launchChannelId, setLaunchChannelId] = useState('');
  const [launchReroll, setLaunchReroll] = useState(false);

  const loadState = useCallback(async (silent = false) => {
    if (silent && busyRef.current) return;
    const startEpoch = mutationEpochRef.current;
    if (!silent) setLoading(true);
    try {
      const [stateRes, chanRes] = await Promise.all([
        fetch('/api/combat/state', { credentials: 'include' }),
        fetch('/api/rolls/channels', { credentials: 'include' }),
      ]);
      // Discard stale background poll if a GM mutation occurred while it was in flight
      if (silent && mutationEpochRef.current !== startEpoch) return;
      if (chanRes.ok) {
        const cData = await chanRes.json();
        const chList: DiscordChannel[] = Array.isArray(cData.channels) ? cData.channels : [];
        setChannels(chList);
        const defId = cData.defaultChannelId || chList[0]?.id || '';
        setDefaultChannelId(defId);
        setStartChannelId(prev => prev || defId);
        setLaunchChannelId(prev => prev || defId);
      }
      if (!stateRes.ok) {
        setBotOnline(false);
        return;
      }
      const data = await stateRes.json();
      if (silent && mutationEpochRef.current !== startEpoch) return;
      setBotOnline(true);
      const encs: EncounterData[] = Array.isArray(data.encounters) ? data.encounters : [];
      setEncounters(encs);
      setPresets(Array.isArray(data.presets) ? data.presets : []);
      const tpls: NpcTemplate[] = Array.isArray(data.templates) ? data.templates : [];
      setTemplates(tpls);
      setConditions(Array.isArray(data.conditions) ? data.conditions : []);
      setWeapons(Array.isArray(data.weapons) ? data.weapons : []);

      if (tpls.length > 0) {
        setSpawnTplId(prev => prev || tpls[0].id);
        setBuilderTplId(prev => prev || tpls[0].id);
      }
      setSelectedChannelId(prev => {
        if (prev && encs.some(e => e.channelId === prev)) return prev;
        return encs[0]?.channelId || '';
      });
    } catch {
      setBotOnline(false);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState(false);
  }, [loadState]);

  // Auto-poll active combat state every 6s while viewing Live tab
  useEffect(() => {
    if (tab !== 'live') return;
    const timer = setInterval(() => {
      loadState(true);
    }, 6000);
    return () => clearInterval(timer);
  }, [tab, loadState]);

  const activeEnc = useMemo(
    () => encounters.find(e => e.channelId === selectedChannelId) || encounters[0] || null,
    [encounters, selectedChannelId]
  );

  const updateEncounterInState = (updated: EncounterData) => {
    setEncounters(prev => {
      const exists = prev.some(e => e.channelId === updated.channelId);
      return exists
        ? prev.map(e => (e.channelId === updated.channelId ? updated : e))
        : [...prev, updated];
    });
    setSelectedChannelId(updated.channelId);
  };

  const apiCall = async (url: string, method: 'POST' | 'DELETE', body?: Record<string, unknown>) => {
    mutationEpochRef.current += 1;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Action failed');
        return null;
      }
      mutationEpochRef.current += 1;
      return data;
    } catch {
      toast.error('Network error reaching server.');
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // ==================== LIVE ENCOUNTER ACTIONS ====================

  const handleStartEncounter = async () => {
    const chId = startChannelId || defaultChannelId;
    if (!chId) {
      toast.error('Select a Discord channel first.');
      return;
    }
    const data = await apiCall('/api/combat/start', 'POST', {
      channelId: chId,
      title: startTitle.trim() || undefined,
      presetId: startPresetId || undefined,
      rerollInit: startRerollInit,
      useThread: startUseThread,
    });
    if (data?.encounter) {
      updateEncounterInState(data.encounter);
      setShowStartPanel(false);
      setStartTitle('');
      setStartPresetId('');
      const where = data.encounter.isThread
        ? `thread "${data.encounter.channelName}"${data.encounter.parentChannelName ? ` (in #${data.encounter.parentChannelName})` : ''}`
        : `#${data.encounter.channelName}`;
      toast.success(`Started "${data.encounter.title}" in ${where}`);
    }
  };

  const handleTurnAction = async (action: 'next' | 'prev' | 'delay' | 'repost' | 'tiebreak') => {
    if (!activeEnc) return;
    const data = await apiCall('/api/combat/turn', 'POST', { channelId: activeEnc.channelId, action });
    if (data?.encounter) {
      updateEncounterInState(data.encounter);
      if (action === 'tiebreak' && data.log?.length) {
        toast.success('Resolved Initiative ties in Discord!');
      } else if (action === 'repost') {
        toast.info('Reposted & pinned Initiative board.');
      }
    }
  };

  const handleEndEncounter = async () => {
    if (!activeEnc) return;
    if (confirmEndChannelId !== activeEnc.channelId) {
      setConfirmEndChannelId(activeEnc.channelId);
      return;
    }
    const endedTitle = activeEnc.title;
    const endedChId = activeEnc.channelId;
    const data = await apiCall('/api/combat/end', 'POST', { channelId: endedChId });
    if (data?.ok) {
      setConfirmEndChannelId(null);
      setEncounters(prev => prev.filter(e => e.channelId !== endedChId));
      toast.success(`Ended "${endedTitle}"`);
    }
  };

  const handleQuickSpawn = async () => {
    if (!activeEnc) return;
    if (!spawnTplId && !spawnName.trim()) {
      toast.error('Pick a template or enter a custom NPC name.');
      return;
    }
    const data = await apiCall('/api/combat/npc/add', 'POST', {
      channelId: activeEnc.channelId,
      templateId: spawnTplId || undefined,
      name: spawnName.trim() || undefined,
      count: Math.max(1, Math.min(15, spawnCount)),
      groupRoll: spawnCount > 1 ? spawnGroupRoll : false,
      hidden: spawnHidden,
      surprised: spawnSurprised,
    });
    if (data?.encounter) {
      updateEncounterInState(data.encounter);
      setSpawnName('');
      toast.success(`Spawned ${data.added} NPC${data.added === 1 ? '' : 's'}!`);
    }
  };

  const handleEditCombatant = async (combatantId: string, edits: Record<string, unknown>, successMsg?: string) => {
    if (!activeEnc) return;
    const data = await apiCall('/api/combat/npc/edit', 'POST', {
      channelId: activeEnc.channelId,
      combatantId,
      edits,
    });
    if (data?.encounter) {
      updateEncounterInState(data.encounter);
      if (successMsg) toast.success(successMsg);
    }
  };

  const handleUnhideAll = async () => {
    if (!activeEnc) return;
    const data = await apiCall('/api/combat/npc/unhide-all', 'POST', { channelId: activeEnc.channelId });
    if (data?.encounter) {
      updateEncounterInState(data.encounter);
      toast.success(`Revealed ${data.revealedCount} hidden NPC(s)!`);
    }
  };

  const handleSaveCurrentAsPreset = async () => {
    if (!activeEnc) return;
    const name = (savePresetName || activeEnc.title).trim();
    if (!name) return;
    const data = await apiCall('/api/combat/presets/save', 'POST', {
      channelId: activeEnc.channelId,
      name,
    });
    if (data?.ok) {
      setShowSavePresetInput(false);
      setSavePresetName('');
      toast.success(`${data.updated ? 'Updated' : 'Saved'} preset "${data.preset.name}"`);
      loadState(true);
    }
  };

  const openRollDrawer = (npc: Combatant) => {
    if (rollDrawerNpcId === npc.id) {
      setRollDrawerNpcId(null);
      return;
    }
    setRollDrawerNpcId(npc.id);
    setRollMode('attack');
    setRollWeapon(npc.weapons?.[0] || weapons[0]?.name || '');
    setRollTarget('');
    setRollAction('');
    setRollRange('');
    setRollSkill('WS');
    setRollMod(0);
  };

  const handleNpcRoll = async (npc: Combatant) => {
    if (!activeEnc) return;
    const data = await apiCall('/api/combat/npc/roll', 'POST', {
      channelId: activeEnc.channelId,
      npcId: npc.id,
      rollType: rollMode,
      weapon: rollMode === 'attack' ? rollWeapon : undefined,
      target: rollMode === 'attack' && rollTarget ? rollTarget : undefined,
      range: rollMode === 'attack' && rollRange ? rollRange : undefined,
      action: rollMode === 'attack' && rollAction ? rollAction : undefined,
      skill: rollMode === 'test' ? rollSkill : undefined,
      modifier: rollMod,
    });
    if (data?.ok) {
      toast.success(`Posted ${npc.name}'s ${rollMode === 'attack' ? rollWeapon : rollSkill} roll to #${activeEnc.channelName}`);
    }
  };

  // ==================== BESTIARY ACTIONS ====================

  const handleSaveTemplate = async () => {
    if (!tplDraft.name.trim()) {
      toast.error('Template name is required.');
      return;
    }
    const cleanUnnatural: Record<string, number> = {};
    for (const k of STAT_KEYS) {
      const v = Math.max(0, Math.trunc(Number(tplDraft.unnaturalStats?.[k] ?? 0) || 0));
      if (v > 0) cleanUnnatural[k] = v;
    }
    const data = await apiCall('/api/combat/templates', 'POST', {
      template: {
        ...tplDraft,
        ap: tplDraft.apByLocation?.body ?? tplDraft.ap ?? 0,
        apByLocation: tplDraft.apByLocation,
        unnaturalT: cleanUnnatural.T ?? 0,
        unnaturalStats: cleanUnnatural,
        id: tplDraft.id && !tplDraft.id.startsWith('builtin_') ? tplDraft.id : undefined,
      },
    });
    if (data?.ok) {
      toast.success(`Saved template "${data.template.name}"`);
      setTplDraft(emptyTemplateDraft());
      loadState(true);
    }
  };

  const handleDeleteTemplate = async (tpl: NpcTemplate) => {
    const data = await apiCall(`/api/combat/templates/${encodeURIComponent(tpl.id)}`, 'DELETE');
    if (data?.ok) {
      toast.info(`Deleted template "${tpl.name}"`);
      if (tplDraft.id === tpl.id) setTplDraft(emptyTemplateDraft());
      loadState(true);
    }
  };

  const loadTemplateIntoEditor = (tpl: NpcTemplate, asClone = false) => {
    const baseAp = Number(tpl.ap ?? 0) || 0;
    const apByLocation: NpcApByLocation = {
      head: tpl.apByLocation?.head ?? baseAp,
      body: tpl.apByLocation?.body ?? baseAp,
      leftArm: tpl.apByLocation?.leftArm ?? baseAp,
      rightArm: tpl.apByLocation?.rightArm ?? baseAp,
      leftLeg: tpl.apByLocation?.leftLeg ?? baseAp,
      rightLeg: tpl.apByLocation?.rightLeg ?? baseAp,
    };
    const unnaturalStats: Record<string, number> = {
      WS: 0, BS: 0, S: 0, T: tpl.unnaturalT || 0, AG: 0, INT: 0, PER: 0, WP: 0, FEL: 0,
      ...(tpl.unnaturalStats || {}),
    };
    setTplDraft({
      id: asClone || tpl.ownerId === 'builtin' ? undefined : tpl.id,
      name: asClone ? `${tpl.name} (Custom)` : tpl.name,
      agility: tpl.agility,
      wounds: tpl.wounds,
      ap: apByLocation.body,
      apByLocation,
      primitiveArmor: Boolean(tpl.primitiveArmor),
      traitAp: tpl.traitAp || 0,
      tb: tpl.tb,
      unnaturalT: unnaturalStats.T || 0,
      unnaturalStats,
      daemonic: tpl.daemonic || 0,
      hasUndying: Boolean(tpl.hasUndying),
      canCrit: Boolean(tpl.canCrit),
      hidden: Boolean(tpl.hidden),
      weapons: [...(tpl.weapons || [])],
      stats: { WS: 30, BS: 30, S: 30, T: 30, AG: 30, INT: 30, PER: 30, WP: 30, FEL: 30, ...(tpl.stats || {}) },
      notes: tpl.notes || '',
    });
  };

  // ==================== PRESET BUILDER ACTIONS ====================

  const handleAddBuilderEntry = () => {
    const tpl = templates.find(t => t.id === builderTplId);
    if (!tpl && !builderEntryName.trim()) {
      toast.error('Pick a template or enter an NPC name.');
      return;
    }
    setBuilderEntries(prev => [
      ...prev,
      {
        key: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        templateId: tpl?.id || '',
        name: builderEntryName.trim() || tpl?.name || 'NPC',
        count: Math.max(1, Math.min(15, builderEntryCount)),
        groupRoll: builderEntryCount > 1 ? builderGroupRoll : false,
        hidden: builderHidden,
        surprised: builderSurprised,
      },
    ]);
    setBuilderEntryName('');
    setBuilderEntryCount(1);
  };

  const handleSaveBuilderPreset = async () => {
    if (!builderName.trim()) {
      toast.error('Enter a Preset Name.');
      return;
    }
    if (builderEntries.length === 0) {
      toast.error('Add at least one NPC or squad to the preset.');
      return;
    }
    const data = await apiCall('/api/combat/presets/save', 'POST', {
      name: builderName.trim(),
      entries: builderEntries.map(e => ({
        templateId: e.templateId || undefined,
        name: e.name,
        count: e.count,
        groupRoll: e.groupRoll,
        hidden: e.hidden,
        surprised: e.surprised,
      })),
    });
    if (data?.ok) {
      toast.success(`${data.updated ? 'Updated' : 'Saved'} encounter preset "${data.preset.name}"!`);
      setBuilderName('');
      setBuilderEntries([]);
      loadState(true);
    }
  };

  const handleLaunchPreset = async (preset: SavedPreset) => {
    const chId = launchChannelId || defaultChannelId;
    if (!chId) {
      toast.error('Select a Discord channel to launch into.');
      return;
    }
    const data = await apiCall('/api/combat/start', 'POST', {
      channelId: chId,
      presetId: preset.id,
      rerollInit: launchReroll,
    });
    if (data?.encounter) {
      updateEncounterInState(data.encounter);
      setTab('live');
      toast.success(`Launched "${preset.name}" into #${data.encounter.channelName}!`);
    }
  };

  const handleDeletePreset = async (preset: SavedPreset) => {
    const data = await apiCall(`/api/combat/presets/${encodeURIComponent(preset.id)}`, 'DELETE');
    if (data?.ok) {
      toast.info(`Deleted preset "${preset.name}"`);
      loadState(true);
    }
  };

  const filteredArmoryWeapons = useMemo(() => {
    const q = weaponSearch.trim().toLowerCase();
    return weapons
      .filter(w => !q || w.name.toLowerCase().includes(q) || w.category.toLowerCase().includes(q))
      .slice(0, 20);
  }, [weapons, weaponSearch]);

  const combatantMap = useMemo(() => {
    const m = new Map<string, Combatant>();
    for (const c of activeEnc?.combatants || []) m.set(c.id, c);
    return m;
  }, [activeEnc]);

  const hiddenCount = useMemo(
    () => (activeEnc?.combatants || []).filter(c => c.hidden).length,
    [activeEnc]
  );

  return (
    <div className="combat-console">
      {/* Header */}
      <div className="combat-console__header">
        <div>
          <h1 className="combat-console__title">⚔️ GM Combat Console</h1>
          <div className="combat-console__subtitle">
            Manage live Discord Initiative, NPC Bestiary &amp; Encounter Presets without slash-command clutter
          </div>
        </div>
        <div className="combat-console__header-actions">
          <span className={`combat-status-pill ${botOnline ? 'combat-status-pill--online' : 'combat-status-pill--offline'}`}>
            {botOnline ? '● Bot Connected' : '● Bot Offline'}
          </span>
          <button type="button" className="btn btn--sm" onClick={() => loadState(false)} disabled={busy}>
            ↻ Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="combat-console__tabs">
        <button
          type="button"
          className={`combat-tab-btn ${tab === 'live' ? 'combat-tab-btn--active' : ''}`}
          onClick={() => setTab('live')}
        >
          ⚔️ Live Encounter ({encounters.length})
        </button>
        <button
          type="button"
          className={`combat-tab-btn ${tab === 'bestiary' ? 'combat-tab-btn--active' : ''}`}
          onClick={() => setTab('bestiary')}
        >
          📖 NPC Bestiary ({templates.length})
        </button>
        <button
          type="button"
          className={`combat-tab-btn ${tab === 'presets' ? 'combat-tab-btn--active' : ''}`}
          onClick={() => setTab('presets')}
        >
          📦 Encounter Presets ({presets.length})
        </button>
      </div>

      {loading ? (
        <div className="combat-console__empty">Loading combat telemetry…</div>
      ) : !botOnline ? (
        <div className="combat-console__empty">
          ⚠️ Could not reach the Discord bot internal API. Make sure the bot is running and retry.
        </div>
      ) : null}

      {/* ==================== TAB 1: LIVE ENCOUNTER ==================== */}
      {!loading && botOnline && tab === 'live' && (
        <div className="combat-section">
          {/* Active Encounter Channel Switcher + Start Encounter */}
          <div className="combat-bar">
            <div className="combat-bar__left">
              {encounters.map(enc => (
                <button
                  key={enc.channelId}
                  type="button"
                  className={`btn btn--sm ${activeEnc?.channelId === enc.channelId ? 'btn--primary' : ''}`}
                  onClick={() => {
                    setSelectedChannelId(enc.channelId);
                    setConfirmEndChannelId(null);
                  }}
                >
                  {enc.isThread ? `🧵 ${enc.title}` : `#${enc.channelName} — ${enc.title}`} (R{enc.round})
                </button>
              ))}
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setShowStartPanel(s => !s)}
              >
                {showStartPanel ? '✕ Cancel Start' : '+ Start Encounter'}
              </button>
            </div>
          </div>

          {(showStartPanel || encounters.length === 0) && (
            <div className="combat-card combat-start-card">
              <div className="combat-card__heading">🚀 Launch New Combat in Discord</div>
              <div className="combat-form-row">
                <div className="combat-field">
                  <label>Discord Channel</label>
                  <ChannelSearchSelect
                    channels={channels.filter(c => !(c as any).isThread)}
                    value={startChannelId}
                    onChange={setStartChannelId}
                    allowEmptyOption
                    emptyLabel="Select channel…"
                    placeholder="Search Discord channels…"
                  />
                </div>
                <div className="combat-field">
                  <label>Title (optional)</label>
                  <input
                    className="input"
                    placeholder="e.g. Underhive Ambush"
                    value={startTitle}
                    onChange={e => setStartTitle(e.target.value)}
                  />
                </div>
                <div className="combat-field">
                  <label>Preset (optional)</label>
                  <select className="input" value={startPresetId} onChange={e => setStartPresetId(e.target.value)}>
                    <option value="">— Fresh Empty Encounter —</option>
                    {presets.map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.combatants.length} NPCs)</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="combat-form-actions">
                <label className="combat-checkbox" title="Posts a launch card in the channel and runs the encounter inside a dedicated thread that auto-archives on Combat End">
                  <input type="checkbox" checked={startUseThread} onChange={e => setStartUseThread(e.target.checked)} />
                  🧵 Create dedicated Combat Thread
                </label>
                {startPresetId && (
                  <label className="combat-checkbox">
                    <input type="checkbox" checked={startRerollInit} onChange={e => setStartRerollInit(e.target.checked)} />
                    Re-roll NPC Initiatives
                  </label>
                )}
                <button type="button" className="btn btn--primary" onClick={handleStartEncounter} disabled={busy}>
                  🚀 Start &amp; Pin Board in Discord
                </button>
              </div>
            </div>
          )}

          {activeEnc && (
            <>
              {/* Turn Controls */}
              <div className="combat-card combat-turn-bar">
                <div className="combat-turn-bar__title">
                  <strong>{activeEnc.title}</strong>
                  <span className="combat-pill">
                    {activeEnc.isThread
                      ? `🧵 ${activeEnc.channelName}${activeEnc.parentChannelName ? ` (in #${activeEnc.parentChannelName})` : ''}`
                      : `#${activeEnc.channelName}`}
                  </span>
                  <span className="combat-pill combat-pill--accent">
                    {activeEnc.combatStarted ? `Round ${activeEnc.round}` : 'Rolling Initiative'}
                  </span>
                </div>
                <div className="combat-turn-bar__buttons">
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={busy || activeEnc.combatants.length === 0}
                    onClick={() => handleTurnAction('next')}
                  >
                    {activeEnc.combatStarted ? '⏭️ Next Turn' : '▶️ Begin Round 1'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={busy || !activeEnc.combatStarted}
                    onClick={() => handleTurnAction('prev')}
                  >
                    ⏮️ Prev
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={busy || !activeEnc.combatStarted}
                    onClick={() => handleTurnAction('delay')}
                  >
                    ⏸️ Delay
                  </button>
                  {activeEnc.hasUnresolvedTies && (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busy}
                      onClick={() => handleTurnAction('tiebreak')}
                    >
                      ⚔️ Resolve Ties
                    </button>
                  )}
                  <button type="button" className="btn btn--sm" disabled={busy} onClick={() => handleTurnAction('repost')}>
                    🔄 Repost
                  </button>
                  {hiddenCount > 0 && (
                    <button type="button" className="btn btn--sm" disabled={busy} onClick={handleUnhideAll}>
                      👁️ Unhide All ({hiddenCount})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => {
                      setShowSavePresetInput(s => !s);
                      setSavePresetName(activeEnc.title);
                    }}
                  >
                    💾 Save Preset
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm combat-btn-danger"
                    disabled={busy}
                    onClick={handleEndEncounter}
                  >
                    {confirmEndChannelId === activeEnc.channelId ? '⚠️ Click Again to Confirm End' : '🏁 End Combat'}
                  </button>
                </div>

                {showSavePresetInput && (
                  <div className="combat-inline-save">
                    <input
                      className="input"
                      value={savePresetName}
                      onChange={e => setSavePresetName(e.target.value)}
                      placeholder="Preset name…"
                    />
                    <button type="button" className="btn btn--primary btn--sm" onClick={handleSaveCurrentAsPreset} disabled={busy}>
                      Save
                    </button>
                    <button type="button" className="btn btn--sm" onClick={() => setShowSavePresetInput(false)}>
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {/* Quick-Spawn Strip */}
              <div className="combat-card combat-spawn-strip">
                <div className="combat-card__heading">⚡ Quick-Spawn Reinforcements</div>
                <div className="combat-form-row">
                  <div className="combat-field" style={{ flex: 2 }}>
                    <label>Bestiary Template</label>
                    <select
                      className="input"
                      value={spawnTplId}
                      onChange={e => {
                        const nextId = e.target.value;
                        setSpawnTplId(nextId);
                        const matched = templates.find(t => t.id === nextId);
                        setSpawnHidden(Boolean(matched?.hidden));
                      }}
                    >
                      <option value="">— Custom (no template) —</option>
                      {templates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name}{t.ownerId === 'builtin' ? '' : ' ★'} (HP {t.wounds} · AP {formatApSummary(t.ap, t.apByLocation)}{t.primitiveArmor ? 'p' : ''} · TB {t.tb}{formatUnnaturalSummary(t.unnaturalStats, t.unnaturalT)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="combat-field" style={{ flex: 2 }}>
                    <label>Name Override (optional)</label>
                    <input
                      className="input"
                      placeholder="Defaults to template name"
                      value={spawnName}
                      onChange={e => setSpawnName(e.target.value)}
                    />
                  </div>
                  <div className="combat-field" style={{ width: 80, flex: 'none' }}>
                    <label>Count</label>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      className="input"
                      value={spawnCount}
                      onChange={e => setSpawnCount(Math.max(1, Math.min(15, parseInt(e.target.value, 10) || 1)))}
                    />
                  </div>
                </div>
                <div className="combat-form-actions">
                  {spawnCount > 1 && (
                    <label className="combat-checkbox">
                      <input type="checkbox" checked={spawnGroupRoll} onChange={e => setSpawnGroupRoll(e.target.checked)} />
                      Shared Squad Initiative
                    </label>
                  )}
                  <label className="combat-checkbox">
                    <input type="checkbox" checked={spawnHidden} onChange={e => setSpawnHidden(e.target.checked)} />
                    🕵️ Hidden
                  </label>
                  <label className="combat-checkbox">
                    <input type="checkbox" checked={spawnSurprised} onChange={e => setSpawnSurprised(e.target.checked)} />
                    ⚠️ Surprised
                  </label>
                  <button type="button" className="btn btn--primary btn--sm" onClick={handleQuickSpawn} disabled={busy}>
                    ⚡ Spawn Into Combat
                  </button>
                </div>
              </div>

              {/* Live Turn Order Roster */}
              <div className="combat-roster">
                {activeEnc.turnSlots.length === 0 ? (
                  <div className="combat-console__empty">
                    No combatants yet. Players can click <strong>🎲 Join / Init</strong> on the Discord board, or spawn NPCs above.
                  </div>
                ) : (
                  activeEnc.turnSlots.map(slot => {
                    const isActiveSlot = activeEnc.combatStarted && activeEnc.activeSlotKey === slot.slotKey;
                    const members = slot.memberIds.map(id => combatantMap.get(id)).filter(Boolean) as Combatant[];
                    return (
                      <div key={slot.slotKey} className={`combat-slot ${isActiveSlot ? 'combat-slot--active' : ''}`}>
                        {slot.isGroup && (
                          <div className="combat-slot__group-header">
                            <span className="combat-init-badge">{slot.totalInit}</span>
                            <strong>{slot.groupName}</strong>
                            <span className="combat-pill">Group ×{members.length}</span>
                            {isActiveSlot && <span className="combat-pill combat-pill--turn">👉 ACTIVE TURN</span>}
                          </div>
                        )}
                        {members.map(c => {
                          const dmgVal = dmgInputs[c.id] || '';
                          const activeConds = c.conditions || [];
                          const availableConds = conditions.filter(
                            cd => !activeConds.some(a => a.toLowerCase() === cd.name.toLowerCase())
                          );
                          return (
                            <div key={c.id} className={`combatant-row ${c.hidden ? 'combatant-row--hidden' : ''}`}>
                              <div className="combatant-row__main">
                                <div className="combatant-row__identity">
                                  {!slot.isGroup && <span className="combat-init-badge">{c.totalInit}</span>}
                                  <strong>{c.name}</strong>
                                  <span className={`combat-pill ${!c.isNpc ? 'combat-pill--pc' : c.isAlly ? 'combat-pill--ally' : ''}`}>
                                    {!c.isNpc ? 'PC' : c.isAlly ? 'Ally' : 'NPC'}
                                  </span>
                                  {c.hidden && <span className="combat-pill">🕵️ Hidden</span>}
                                  {c.canCrit && <span className="combat-pill">⭐ Crit</span>}
                                  {!slot.isGroup && isActiveSlot && (
                                    <span className="combat-pill combat-pill--turn">👉 ACTIVE TURN</span>
                                  )}
                                </div>

                                <div className="combatant-row__stats">
                                  {c.woundsCurrent !== undefined && (
                                    <span>
                                      <strong>HP:</strong> {c.woundsCurrent}/{c.woundsMax ?? c.woundsCurrent}{' '}
                                      {c.healthBadge && <span className="combat-badge-inline">{c.healthBadge}</span>}
                                    </span>
                                  )}
                                  {c.isNpc && (
                                    <>
                                      <span>
                                        <strong>AP:</strong> {formatApSummary(c.ap, c.apByLocation)}{c.primitiveArmor ? ' (Prim)' : ''}
                                        {c.traitAp ? ` +${c.traitAp} Nat` : ''}
                                      </span>
                                      <span>
                                        <strong>TB:</strong> {c.tb ?? 3}
                                        {formatUnnaturalSummary(c.unnaturalStats, c.unnaturalT)}
                                        {c.daemonic ? ` +Dae(${c.daemonic})` : ''}
                                        {c.hasUndying ? ' · Undying' : ''}
                                      </span>
                                      {c.weapons && c.weapons.length > 0 && (
                                        <span><strong>🔫</strong> {c.weapons.join(', ')}</span>
                                      )}
                                    </>
                                  )}
                                </div>

                                {/* Condition pills + 1-click toggle */}
                                <div className="combatant-row__conds">
                                  {activeConds.map(cond => {
                                    const def = conditions.find(x => x.name.toLowerCase() === cond.toLowerCase());
                                    return (
                                      <button
                                        key={cond}
                                        type="button"
                                        className="combat-cond-chip"
                                        title={`Click to remove ${cond}`}
                                        disabled={busy}
                                        onClick={() => handleEditCombatant(c.id, { condition: cond })}
                                      >
                                        {def ? `${def.emoji} ` : ''}{cond} ×
                                      </button>
                                    );
                                  })}
                                  {availableConds.length > 0 && (
                                    <select
                                      className="combat-cond-add"
                                      value=""
                                      disabled={busy}
                                      onChange={e => {
                                        if (e.target.value) {
                                          handleEditCombatant(c.id, { condition: e.target.value });
                                        }
                                      }}
                                    >
                                      <option value="">+ Status</option>
                                      {availableConds.map(cd => (
                                        <option key={cd.id} value={cd.name}>{cd.emoji} {cd.name}</option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              </div>

                              {/* GM Quick Actions */}
                              <div className="combatant-row__controls">
                                {c.isNpc && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn--sm combat-btn-dmg"
                                      disabled={busy}
                                      onClick={() => handleEditCombatant(c.id, { damage: 1 })}
                                    >
                                      -1
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn--sm combat-btn-dmg"
                                      disabled={busy}
                                      onClick={() => handleEditCombatant(c.id, { damage: 5 })}
                                    >
                                      -5
                                    </button>
                                    <input
                                      className="input combat-dmg-input"
                                      placeholder="+dmg / -heal"
                                      value={dmgVal}
                                      onChange={e => setDmgInputs(prev => ({ ...prev, [c.id]: e.target.value }))}
                                      onKeyDown={e => {
                                        if (e.key === 'Enter' && dmgVal.trim()) {
                                          const n = parseInt(dmgVal.trim(), 10);
                                          if (!Number.isNaN(n) && n !== 0) {
                                            handleEditCombatant(c.id, { damage: n });
                                            setDmgInputs(prev => ({ ...prev, [c.id]: '' }));
                                          }
                                        }
                                      }}
                                    />
                                    <button
                                      type="button"
                                      className="btn btn--sm"
                                      disabled={busy || !dmgVal.trim()}
                                      onClick={() => {
                                        const n = parseInt(dmgVal.trim(), 10);
                                        if (!Number.isNaN(n) && n !== 0) {
                                          handleEditCombatant(c.id, { damage: n });
                                          setDmgInputs(prev => ({ ...prev, [c.id]: '' }));
                                        }
                                      }}
                                    >
                                      Apply
                                    </button>
                                    {!c.isAlly && (
                                      <button
                                        type="button"
                                        className="btn btn--sm"
                                        disabled={busy}
                                        title={c.hidden ? 'Reveal in public Initiative' : 'Hide from players'}
                                        onClick={() => handleEditCombatant(c.id, { hidden: !c.hidden })}
                                      >
                                        {c.hidden ? '👁️ Reveal' : '🕵️ Hide'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className={`btn btn--sm ${c.canCrit ? 'btn--primary' : ''}`}
                                      disabled={busy}
                                      title="Toggle Critical Wounds (stays at <= 0 HP)"
                                      onClick={() => handleEditCombatant(c.id, { canCrit: !c.canCrit })}
                                    >
                                      ⭐
                                    </button>
                                    <button
                                      type="button"
                                      className={`btn btn--sm ${rollDrawerNpcId === c.id ? 'btn--primary' : ''}`}
                                      onClick={() => openRollDrawer(c)}
                                    >
                                      ⚔️ Roll
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="btn btn--sm combat-btn-danger"
                                  disabled={busy}
                                  title={!c.isNpc ? 'Click twice to confirm removing PC' : 'Remove from combat'}
                                  onClick={() => {
                                    if (!c.isNpc && confirmRemoveId !== c.id) {
                                      setConfirmRemoveId(c.id);
                                      return;
                                    }
                                    setConfirmRemoveId(null);
                                    handleEditCombatant(c.id, { remove: true }, `Removed ${c.name}`);
                                  }}
                                >
                                  {!c.isNpc && confirmRemoveId === c.id ? '⚠️ Confirm Remove PC' : '💀'}
                                </button>
                              </div>

                              {/* Inline NPC Roll Drawer */}
                              {c.isNpc && rollDrawerNpcId === c.id && (
                                <div className="combat-roll-drawer">
                                  <div className="combat-roll-drawer__modes">
                                    <button
                                      type="button"
                                      className={`btn btn--sm ${rollMode === 'attack' ? 'btn--primary' : ''}`}
                                      onClick={() => setRollMode('attack')}
                                    >
                                      ⚔️ Attack
                                    </button>
                                    <button
                                      type="button"
                                      className={`btn btn--sm ${rollMode === 'test' ? 'btn--primary' : ''}`}
                                      onClick={() => setRollMode('test')}
                                    >
                                      🎲 Skill / Stat Test
                                    </button>
                                  </div>

                                  {rollMode === 'attack' ? (
                                    <div className="combat-form-row">
                                      <div className="combat-field">
                                        <label>Weapon</label>
                                        <select className="input" value={rollWeapon} onChange={e => setRollWeapon(e.target.value)}>
                                          {(c.weapons || []).map(w => (
                                            <option key={`eq_${w}`} value={w}>★ {w}</option>
                                          ))}
                                          {weapons.map(w => (
                                            <option key={w.name} value={w.name}>{w.name} ({w.category})</option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="combat-field">
                                        <label>Target (enables 2.5E Damage Button)</label>
                                        <select className="input" value={rollTarget} onChange={e => setRollTarget(e.target.value)}>
                                          <option value="">— Untargeted —</option>
                                          {activeEnc.combatants
                                            .filter(t => t.id !== c.id)
                                            .map(t => (
                                              <option key={t.id} value={t.id}>
                                                {t.name} ({!t.isNpc ? 'PC' : t.isAlly ? 'Ally' : 'NPC'})
                                              </option>
                                            ))}
                                        </select>
                                      </div>
                                      <div className="combat-field">
                                        <label>Action</label>
                                        <select className="input" value={rollAction} onChange={e => setRollAction(e.target.value)}>
                                          <option value="">Standard (+10)</option>
                                          <option value="Aim">Aim (+10)</option>
                                          <option value="Full Aim">Full Aim (+20)</option>
                                          <option value="Semi-Auto">Semi-Auto (+0)</option>
                                          <option value="Full Auto">Full Auto (-10)</option>
                                          <option value="All Out">All Out (+30)</option>
                                          <option value="Charge">Charge (+20)</option>
                                          <option value="Called Shot">Called Shot (-20)</option>
                                        </select>
                                      </div>
                                      <div className="combat-field">
                                        <label>Range</label>
                                        <select className="input" value={rollRange} onChange={e => setRollRange(e.target.value)}>
                                          <option value="">Standard (+0)</option>
                                          <option value="30">Point Blank (+30)</option>
                                          <option value="10">Short (+10)</option>
                                          <option value="-10">Long (-10)</option>
                                          <option value="-30">Extreme (-30)</option>
                                        </select>
                                      </div>
                                      <div className="combat-field" style={{ width: 80, flex: 'none' }}>
                                        <label>Mod</label>
                                        <input
                                          type="number"
                                          className="input"
                                          value={rollMod}
                                          onChange={e => setRollMod(parseInt(e.target.value, 10) || 0)}
                                        />
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="combat-form-row">
                                      <div className="combat-field">
                                        <label>Characteristic / Test</label>
                                        <select className="input" value={rollSkill} onChange={e => setRollSkill(e.target.value)}>
                                          {STAT_KEYS.map(k => (
                                            <option key={k} value={k}>{k} ({c.stats?.[k] ?? 30})</option>
                                          ))}
                                          <option value="Dodge">Dodge (AG {c.stats?.AG ?? 30})</option>
                                          <option value="Parry">Parry (WS {c.stats?.WS ?? 30})</option>
                                          <option value="Awareness">Awareness (PER {c.stats?.PER ?? 30})</option>
                                        </select>
                                      </div>
                                      <div className="combat-field" style={{ width: 90, flex: 'none' }}>
                                        <label>Mod</label>
                                        <input
                                          type="number"
                                          className="input"
                                          value={rollMod}
                                          onChange={e => setRollMod(parseInt(e.target.value, 10) || 0)}
                                        />
                                      </div>
                                    </div>
                                  )}

                                  <div className="combat-form-actions">
                                    <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => handleNpcRoll(c)}>
                                      🎲 Post Roll to #{activeEnc.channelName}
                                    </button>
                                    <button type="button" className="btn btn--sm" onClick={() => setRollDrawerNpcId(null)}>
                                      Close
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 2: NPC BESTIARY ==================== */}
      {!loading && botOnline && tab === 'bestiary' && (
        <div className="combat-two-col">
          {/* Template Library List */}
          <div className="combat-card">
            <div className="combat-card__heading">📖 Bestiary Library ({templates.length})</div>
            <div className="combat-list">
              {templates.map(tpl => (
                <div key={tpl.id} className="combat-list-item">
                  <div>
                    <div className="combat-list-item__title">
                      <strong>{tpl.name}</strong>
                      <span className="combat-pill">{tpl.ownerId === 'builtin' ? 'Starter' : '★ Custom'}</span>
                      {tpl.canCrit && <span className="combat-pill">⭐ Crit</span>}
                      {tpl.hasUndying && <span className="combat-pill">Undying</span>}
                    </div>
                    <div className="combat-list-item__meta">
                      Ag {tpl.agility} · HP {tpl.wounds} · AP {formatApSummary(tpl.ap, tpl.apByLocation)}{tpl.primitiveArmor ? 'p' : ''}
                      {tpl.traitAp ? `+${tpl.traitAp}n` : ''} · TB {tpl.tb}
                      {formatUnnaturalSummary(tpl.unnaturalStats, tpl.unnaturalT)}
                      {tpl.daemonic ? `+Dae(${tpl.daemonic})` : ''}
                      {tpl.weapons.length > 0 ? ` · 🔫 ${tpl.weapons.join(', ')}` : ''}
                    </div>
                    {tpl.notes && <div className="combat-list-item__notes">{tpl.notes}</div>}
                  </div>
                  <div className="combat-list-item__actions">
                    {activeEnc && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        disabled={busy}
                        onClick={async () => {
                          const data = await apiCall('/api/combat/npc/add', 'POST', {
                            channelId: activeEnc.channelId,
                            templateId: tpl.id,
                            count: 1,
                          });
                          if (data?.encounter) {
                            updateEncounterInState(data.encounter);
                            toast.success(`Spawned ${tpl.name} into #${activeEnc.channelName}!`);
                          }
                        }}
                      >
                        ⚡ Spawn
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => loadTemplateIntoEditor(tpl, tpl.ownerId === 'builtin')}
                    >
                      {tpl.ownerId === 'builtin' ? '📋 Clone' : '✏️ Edit'}
                    </button>
                    {tpl.ownerId !== 'builtin' && (
                      <button
                        type="button"
                        className="btn btn--sm combat-btn-danger"
                        disabled={busy}
                        onClick={() => handleDeleteTemplate(tpl)}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Template Visual Editor */}
          <div className="combat-card">
            <div className="combat-card__heading">
              {tplDraft.id ? `✏️ Editing: ${tplDraft.name}` : '➕ Create Custom NPC Template'}
            </div>
            <div className="combat-form-row">
              <div className="combat-field" style={{ flex: 2 }}>
                <label>Archetype Name</label>
                <input
                  className="input"
                  placeholder="e.g. Chaos Marine, Skitarii, Plaguebearer"
                  value={tplDraft.name}
                  onChange={e => setTplDraft(prev => ({ ...prev, name: e.target.value }))}
                />
              </div>
              <div className="combat-field">
                <label>Wounds</label>
                <input
                  type="number"
                  className="input"
                  value={tplDraft.wounds ?? 10}
                  onChange={e => setTplDraft(prev => ({ ...prev, wounds: parseInt(e.target.value, 10) || 1 }))}
                />
              </div>
              <div className="combat-field">
                <label>Agility</label>
                <input
                  type="number"
                  className="input"
                  value={tplDraft.agility ?? 30}
                  onChange={e => {
                    const v = parseInt(e.target.value, 10) || 30;
                    setTplDraft(prev => ({ ...prev, agility: v, stats: { ...prev.stats, AG: v } }));
                  }}
                />
              </div>
            </div>

            <div className="combat-form-row">
              <div className="combat-field">
                <label>Natural/Machine AP</label>
                <input
                  type="number"
                  className="input"
                  value={tplDraft.traitAp ?? 0}
                  onChange={e => setTplDraft(prev => ({ ...prev, traitAp: parseInt(e.target.value, 10) || 0 }))}
                />
              </div>
              <div className="combat-field">
                <label>Base TB</label>
                <input
                  type="number"
                  className="input"
                  value={tplDraft.tb ?? 3}
                  onChange={e => {
                    const v = parseInt(e.target.value, 10) || 0;
                    setTplDraft(prev => ({ ...prev, tb: v, stats: { ...prev.stats, T: v * 10 } }));
                  }}
                />
              </div>
              <div className="combat-field">
                <label>Daemonic (+)</label>
                <input
                  type="number"
                  className="input"
                  value={tplDraft.daemonic ?? 0}
                  onChange={e => setTplDraft(prev => ({ ...prev, daemonic: parseInt(e.target.value, 10) || 0 }))}
                />
              </div>
            </div>

            <div className="combat-field" style={{ marginTop: 8 }}>
              <label>Worn AP by Location</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6 }}>
                {AP_LOCATIONS.map(loc => (
                  <div key={loc.key} className="combat-stat-cell">
                    <span>{loc.label}</span>
                    <input
                      type="number"
                      min={0}
                      className="input"
                      value={tplDraft.apByLocation?.[loc.key] ?? 0}
                      onChange={e => {
                        const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setTplDraft(prev => {
                          const nextLoc = { ...prev.apByLocation, [loc.key]: val };
                          return {
                            ...prev,
                            ap: nextLoc.body,
                            apByLocation: nextLoc,
                          };
                        });
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="combat-flags-row">
              <label className="combat-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(tplDraft.primitiveArmor)}
                  onChange={e => setTplDraft(prev => ({ ...prev, primitiveArmor: e.target.checked }))}
                />
                Primitive Armour
              </label>
              <label className="combat-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(tplDraft.hasUndying)}
                  onChange={e => setTplDraft(prev => ({ ...prev, hasUndying: e.target.checked }))}
                />
                Undying (TB ignores 0-AP gate)
              </label>
              <label className="combat-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(tplDraft.canCrit)}
                  onChange={e => setTplDraft(prev => ({ ...prev, canCrit: e.target.checked }))}
                />
                ⭐ Crit-Capable Boss/Elite
              </label>
              <label className="combat-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(tplDraft.hidden)}
                  onChange={e => setTplDraft(prev => ({ ...prev, hidden: e.target.checked }))}
                />
                🕵️ Hidden by default
              </label>
            </div>

            <div className="combat-field" style={{ marginTop: 8 }}>
              <label>Characteristics &amp; Unnatural (+)</label>
              <div className="combat-stats-grid">
                {STAT_KEYS.map(k => (
                  <div key={k} className="combat-stat-cell">
                    <span>{k}</span>
                    <input
                      type="number"
                      className="input"
                      value={tplDraft.stats[k] ?? 30}
                      onChange={e => {
                        const val = parseInt(e.target.value, 10) || 0;
                        setTplDraft(prev => ({
                          ...prev,
                          ...(k === 'AG' ? { agility: val } : {}),
                          ...(k === 'T' ? { tb: Math.floor(val / 10) } : {}),
                          stats: { ...prev.stats, [k]: val },
                        }));
                      }}
                    />
                    <span style={{ fontSize: '0.62rem', opacity: 0.72, marginTop: 2 }}>Unnat</span>
                    <input
                      type="number"
                      min={0}
                      className="input"
                      title={`Unnatural ${k} (+)`}
                      value={tplDraft.unnaturalStats?.[k] ?? 0}
                      onChange={e => {
                        const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setTplDraft(prev => ({
                          ...prev,
                          ...(k === 'T' ? { unnaturalT: val } : {}),
                          unnaturalStats: { ...prev.unnaturalStats, [k]: val },
                        }));
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="combat-field" style={{ marginTop: 8 }}>
              <label>Equipped Armory Weapons</label>
              <div className="combat-weapon-chips">
                {tplDraft.weapons.map(w => (
                  <button
                    key={w}
                    type="button"
                    className="combat-cond-chip"
                    onClick={() => setTplDraft(prev => ({ ...prev, weapons: prev.weapons.filter(x => x !== w) }))}
                  >
                    🔫 {w} ×
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder="Search Armory weapons to add (e.g. Lasgun, Bolter, Chainsword)…"
                value={weaponSearch}
                onChange={e => setWeaponSearch(e.target.value)}
              />
              {weaponSearch.trim() && (
                <div className="combat-weapon-results">
                  {filteredArmoryWeapons.map(w => (
                    <button
                      key={w.name}
                      type="button"
                      className="combat-weapon-option"
                      onClick={() => {
                        if (!tplDraft.weapons.includes(w.name)) {
                          setTplDraft(prev => ({ ...prev, weapons: [...prev.weapons, w.name] }));
                        }
                        setWeaponSearch('');
                      }}
                    >
                      <span><strong>{w.name}</strong> ({w.category})</span>
                      <span className="combat-weapon-meta">{w.damage} {w.type} · Pen {w.pen}</span>
                    </button>
                  ))}
                  {filteredArmoryWeapons.length === 0 && (
                    <div className="combat-weapon-empty">No matching Armory weapons.</div>
                  )}
                </div>
              )}
            </div>

            <div className="combat-field" style={{ marginTop: 8 }}>
              <label>Notes (optional)</label>
              <input
                className="input"
                placeholder="Tactics, armour notes, traits…"
                value={tplDraft.notes || ''}
                onChange={e => setTplDraft(prev => ({ ...prev, notes: e.target.value }))}
              />
            </div>

            <div className="combat-form-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn--primary" onClick={handleSaveTemplate} disabled={busy}>
                💾 Save Template
              </button>
              <button type="button" className="btn" onClick={() => setTplDraft(emptyTemplateDraft())}>
                Clear Form
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ENCOUNTER PRESETS ==================== */}
      {!loading && botOnline && tab === 'presets' && (
        <div className="combat-two-col">
          {/* Saved Presets List */}
          <div className="combat-card">
            <div className="combat-card__heading">📦 Saved Encounter Presets ({presets.length})</div>
            <div className="combat-form-row" style={{ marginBottom: 10 }}>
              <div className="combat-field">
                <label>Launch Target Channel</label>
                <ChannelSearchSelect
                  channels={channels}
                  value={launchChannelId}
                  onChange={setLaunchChannelId}
                  allowEmptyOption
                  emptyLabel="Select channel…"
                  placeholder="Search Discord channels…"
                />
              </div>
              <label className="combat-checkbox" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>
                <input type="checkbox" checked={launchReroll} onChange={e => setLaunchReroll(e.target.checked)} />
                Re-roll Init on Launch
              </label>
            </div>

            {presets.length === 0 ? (
              <div className="combat-console__empty">No saved presets yet — build one on the right!</div>
            ) : (
              <div className="combat-list">
                {presets.map(p => {
                  const hiddenN = p.combatants.filter(c => c.hidden).length;
                  return (
                    <div key={p.id} className="combat-list-item">
                      <div>
                        <div className="combat-list-item__title">
                          <strong>{p.name}</strong>
                          <span className="combat-pill">{p.combatants.length} NPC{p.combatants.length === 1 ? '' : 's'}</span>
                          {hiddenN > 0 && <span className="combat-pill">🕵️ {hiddenN} hidden</span>}
                        </div>
                        <div className="combat-list-item__meta">
                          {p.combatants.slice(0, 6).map(c => c.name).join(', ')}
                          {p.combatants.length > 6 ? ` +${p.combatants.length - 6} more` : ''}
                        </div>
                      </div>
                      <div className="combat-list-item__actions">
                        <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => handleLaunchPreset(p)}>
                          🚀 Launch
                        </button>
                        <button type="button" className="btn btn--sm combat-btn-danger" disabled={busy} onClick={() => handleDeletePreset(p)}>
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Visual Encounter Preset Builder */}
          <div className="combat-card">
            <div className="combat-card__heading">🛠️ Visual Encounter Builder</div>
            <div className="combat-field" style={{ marginBottom: 10 }}>
              <label>Preset Name</label>
              <input
                className="input"
                placeholder="e.g. Chapter 2 — Shrine Ambush"
                value={builderName}
                onChange={e => setBuilderName(e.target.value)}
              />
            </div>

            <div className="combat-form-row">
              <div className="combat-field" style={{ flex: 2 }}>
                <label>NPC Template</label>
                <select className="input" value={builderTplId} onChange={e => setBuilderTplId(e.target.value)}>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name}{t.ownerId === 'builtin' ? '' : ' ★'} (HP {t.wounds} · AP {t.ap}{t.primitiveArmor ? 'p' : ''})
                    </option>
                  ))}
                </select>
              </div>
              <div className="combat-field" style={{ flex: 2 }}>
                <label>Custom Label (optional)</label>
                <input
                  className="input"
                  placeholder="e.g. Shrine Guard"
                  value={builderEntryName}
                  onChange={e => setBuilderEntryName(e.target.value)}
                />
              </div>
              <div className="combat-field" style={{ width: 75, flex: 'none' }}>
                <label>Count</label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  className="input"
                  value={builderEntryCount}
                  onChange={e => setBuilderEntryCount(Math.max(1, Math.min(15, parseInt(e.target.value, 10) || 1)))}
                />
              </div>
            </div>

            <div className="combat-form-actions" style={{ marginBottom: 12 }}>
              {builderEntryCount > 1 && (
                <label className="combat-checkbox">
                  <input type="checkbox" checked={builderGroupRoll} onChange={e => setBuilderGroupRoll(e.target.checked)} />
                  Grouped Squad
                </label>
              )}
              <label className="combat-checkbox">
                <input type="checkbox" checked={builderHidden} onChange={e => setBuilderHidden(e.target.checked)} />
                🕵️ Hidden
              </label>
              <label className="combat-checkbox">
                <input type="checkbox" checked={builderSurprised} onChange={e => setBuilderSurprised(e.target.checked)} />
                ⚠️ Surprised
              </label>
              <button type="button" className="btn btn--sm" onClick={handleAddBuilderEntry}>
                + Add to Encounter
              </button>
            </div>

            <div className="combat-list" style={{ marginBottom: 12 }}>
              {builderEntries.length === 0 ? (
                <div className="combat-weapon-empty">Add squads or bosses above to compose your preset.</div>
              ) : (
                builderEntries.map(entry => (
                  <div key={entry.key} className="combat-list-item">
                    <div>
                      <strong>{entry.count > 1 ? `${entry.count}× ` : ''}{entry.name}</strong>
                      {entry.groupRoll && entry.count > 1 && <span className="combat-pill">Grouped</span>}
                      {entry.hidden && <span className="combat-pill">🕵️ Hidden</span>}
                      {entry.surprised && <span className="combat-pill">⚠️ Surprised</span>}
                    </div>
                    <button
                      type="button"
                      className="btn btn--sm combat-btn-danger"
                      onClick={() => setBuilderEntries(prev => prev.filter(x => x.key !== entry.key))}
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              className="btn btn--primary"
              disabled={busy || !builderName.trim() || builderEntries.length === 0}
              onClick={handleSaveBuilderPreset}
            >
              💾 Save Encounter Preset ({builderEntries.reduce((s, e) => s + e.count, 0)} NPCs)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
