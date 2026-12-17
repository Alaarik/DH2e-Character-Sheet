import { useState, useEffect, useCallback } from 'react';
import { AuthUser, UserRole } from '../hooks/useAuth';
import { CharacterSummary, useCharacterList } from '../hooks/useCharacter';
import EditModal from '../components/EditModal';
import ChannelSearchSelect from '../components/ChannelSearchSelect';
import ChargenWizard from '../components/ChargenWizard';
import TabBar from '../components/TabBar';
import OperativeFlairBadge from '../components/OperativeFlairBadge';
import { resolveOperativeFlair } from '../data/operativeFlair';
import { getPortraitThumbUrl } from '../utils/portraitUtils';

interface ToastAPI {
  success: (msg: string) => void;
  error: (msg: string) => void;
  info: (msg: string) => void;
}

interface AdminUserRow {
  discord_id: string;
  username: string;
  avatar_url: string | null;
  role: UserRole;
  last_login: string | null;
  character_count: number;
  is_env_admin: boolean;
}

interface Props {
  user: AuthUser;
  onSelectCharacter: (id: number, name: string) => void;
  toast: ToastAPI;
  onAddCharacter?: (trigger: () => void) => void;
  onCreatingChange?: (creating: boolean) => void;
}

export default function CharacterList({ user, onSelectCharacter, toast, onAddCharacter, onCreatingChange }: Props) {
  const isGmOrAdmin = user.role === 'gm' || user.role === 'admin';
  const isAdmin = user.role === 'admin';

  const [gmMode, setGmMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { characters, loading, refresh } = useCharacterList(isGmOrAdmin && gmMode ? 'all' : 'own');
  const [showChargen, setShowChargen] = useState(false);

  // Admin modal state
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [adminChars, setAdminChars] = useState<CharacterSummary[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [preassignId, setPreassignId] = useState('');
  const [preassignName, setPreassignName] = useState('');
  const [preassignRole, setPreassignRole] = useState<UserRole>('gm');
  const [transferCharId, setTransferCharId] = useState('');
  const [transferTargetId, setTransferTargetId] = useState('');
  const [rollChannels, setRollChannels] = useState<{ id: string; name: string; guildId: string; guildName: string }[]>([]);
  const [defaultRollChannelId, setDefaultRollChannelId] = useState<string>('');
  const [botOnline, setBotOnline] = useState<boolean>(false);
  const [savingDefaultChannel, setSavingDefaultChannel] = useState<boolean>(false);
  const [refreshingData, setRefreshingData] = useState<boolean>(false);

  const setChargen = (val: boolean) => {
    setShowChargen(val);
    onCreatingChange?.(val);
  };

  // Register trigger with parent so bezel button can fire it
  useState(() => { onAddCharacter?.(() => setChargen(true)); });

  const toastError = toast.error;
  const loadAdminUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    try {
      const [usersRes, charsRes, channelsRes] = await Promise.all([
        fetch('/api/admin/users', { credentials: 'include' }),
        fetch('/api/characters?scope=all', { credentials: 'include' }),
        fetch('/api/rolls/channels', { credentials: 'include' }),
      ]);
      if (usersRes.ok) {
        const data = await usersRes.json();
        setAdminUsers(Array.isArray(data) ? data : []);
      } else {
        toastError('Failed to load users');
      }
      if (charsRes.ok) {
        const cData = await charsRes.json();
        setAdminChars(Array.isArray(cData) ? cData : []);
      }
      if (channelsRes.ok) {
        const chData = await channelsRes.json();
        setRollChannels(Array.isArray(chData.channels) ? chData.channels : []);
        setDefaultRollChannelId(chData.defaultChannelId || '');
        setBotOnline(Boolean(chData.botOnline));
      }
    } catch {
      toastError('Network error loading users');
    }
    setLoadingUsers(false);
  }, [isAdmin, toastError]);

  useEffect(() => {
    if (showAdminModal) {
      loadAdminUsers();
    }
  }, [showAdminModal, loadAdminUsers]);

  const handleRoleChange = async (discordId: string, newRole: UserRole) => {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(discordId)}/role`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (res.ok) {
        setAdminUsers(prev => prev.map(u => (u.discord_id === discordId ? { ...u, role: newRole } : u)));
        toast.success(`Updated role to ${newRole.toUpperCase()}`);
      } else {
        toast.error(data.error || 'Failed to update role');
      }
    } catch {
      toast.error('Network error updating role');
    }
  };

  const handlePreassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preassignId.trim()) return;
    try {
      const res = await fetch('/api/admin/users/preassign', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discord_id: preassignId.trim(),
          username: preassignName.trim() || undefined,
          role: preassignRole,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Assigned ${preassignRole.toUpperCase()} to ${data.username}`);
        setPreassignId('');
        setPreassignName('');
        loadAdminUsers();
      } else {
        toast.error(data.error || 'Failed to assign role');
      }
    } catch {
      toast.error('Network error assigning role');
    }
  };

  const handleSaveDefaultChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDefaultChannel(true);
    try {
      const res = await fetch('/api/rolls/default-channel', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: defaultRollChannelId || null }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(defaultRollChannelId ? 'Default Discord roll channel updated' : 'Default Discord roll channel cleared');
      } else {
        toast.error(data.error || 'Failed to save default channel');
      }
    } catch {
      toast.error('Network error saving default channel');
    } finally {
      setSavingDefaultChannel(false);
    }
  };

  const handleRefreshRulesData = async () => {
    setRefreshingData(true);
    try {
      const res = await fetch('/api/admin/refresh-data', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        if (data.botRefreshed) {
          const c = data.botCounts;
          const detail = c ? ` (${c.weapons} weapons, ${c.powers} powers, ${c.talents} talents)` : '';
          toast.success(`Sheet & Bot data refreshed from Google Sheets${detail}`);
        } else {
          toast.success(`Sheet caches cleared! Bot not reached: ${data.botMessage}`);
        }
      } else {
        toast.error(data.error || 'Failed to refresh data');
      }
    } catch {
      toast.error('Network error refreshing data');
    } finally {
      setRefreshingData(false);
    }
  };

  const handleTransferOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferCharId || !transferTargetId) return;
    try {
      const res = await fetch(`/api/admin/characters/${encodeURIComponent(transferCharId)}/owner`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_discord_id: transferTargetId }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Transferred "${data.name}" to ${data.owner_username}`);
        setTransferCharId('');
        setTransferTargetId('');
        loadAdminUsers();
        refresh();
      } else {
        toast.error(data.error || 'Failed to transfer character');
      }
    } catch {
      toast.error('Network error transferring character');
    }
  };

  const handleChargenComplete = async (charData: any) => {
    try {
      const res = await fetch('/api/characters', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(charData),
      });
      if (res.ok) {
        const data = await res.json();
        setChargen(false);
        refresh();
        toast.success(`Created "${charData.name}"!`);
        onSelectCharacter(data.id, charData.name);
      } else {
        const data = await res.json();
        toast.error(data.error || 'Failed to create character');
      }
    } catch {
      toast.error('Network error — check your connection.');
    }
  };

  if (showChargen) {
    return <ChargenWizard onComplete={handleChargenComplete} onCancel={() => setChargen(false)} />;
  }

  const filteredCharacters = gmMode && searchQuery.trim()
    ? characters.filter(c => {
        const q = searchQuery.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          (c.owner_username || '').toLowerCase().includes(q) ||
          (c.discord_user_id || '').toLowerCase().includes(q)
        );
      })
    : characters;

  if (loading) {
    return (
      <div className="page">
        <div className="page-header">
          <div className="skeleton skeleton--title" style={{ margin: '0 auto' }} />
          <div className="skeleton skeleton--text" style={{ margin: '8px auto 0', width: '50%' }} />
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-sm)', marginBottom: 'var(--space-lg)' }}>
          <div className="skeleton" style={{ height: 40, flex: 1, borderRadius: 'var(--radius-md)' }} />
          <div className="skeleton" style={{ height: 40, flex: 1, borderRadius: 'var(--radius-md)' }} />
        </div>
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">G-1289 Primer</h1>
        <p className="page-subtitle">
          {gmMode ? 'Viewing all player character sheets' : 'Select a character to view or edit'}
        </p>
      </div>

      {/* GM / Admin Mode Controls */}
      {isGmOrAdmin && (
        <div className="gm-toolbar">
          <div className="gm-toolbar__tabs">
            <button
              type="button"
              className={`gm-toolbar__tab ${!gmMode ? 'gm-toolbar__tab--active' : ''}`}
              onClick={() => setGmMode(false)}
            >
              My Sheets
            </button>
            <button
              type="button"
              className={`gm-toolbar__tab ${gmMode ? 'gm-toolbar__tab--active' : ''}`}
              onClick={() => setGmMode(true)}
            >
              ⚜ {isAdmin ? 'All Sheets' : 'All Sheets (GM)'}
            </button>
          </div>

          <div className="gm-toolbar__actions">
            <span className={`gm-toolbar__role ${isAdmin ? 'gm-toolbar__role--admin' : ''}`}>
              {isAdmin ? '⚙ ADMIN' : '⚜ GM'}
            </span>
            {isAdmin && (
              <div className="gm-toolbar__btns">
                <button
                  type="button"
                  className="btn gm-toolbar__btn"
                  onClick={handleRefreshRulesData}
                  disabled={refreshingData}
                  title="Clear Sheet caches and trigger Discord Bot Google Sheets refresh"
                >
                  {refreshingData ? 'Refreshing…' : '↻ Refresh'}
                </button>
                <button
                  type="button"
                  className="btn gm-toolbar__btn"
                  onClick={() => setShowAdminModal(true)}
                >
                  Manage Roles
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search filter in GM Mode */}
      {isGmOrAdmin && gmMode && (
        <div style={{ marginBottom: 'var(--space-md)' }}>
          <input
            className="input"
            placeholder="Filter by character or player name..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>
      )}

      {/* Character Grid */}
      {filteredCharacters.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon">📋</div>
          <p className="empty-state__text">
            {gmMode
              ? 'No matching player characters found.'
              : 'Welcome to the G-1289 Primer! Create your first Operative to begin.'}
          </p>
          {!gmMode && (
            <button
              type="button"
              className="btn btn--primary"
              style={{ marginTop: 'var(--space-md)', padding: '10px 20px', fontSize: '0.92rem' }}
              onClick={() => setShowChargen(true)}
            >
              + Create New Character
            </button>
          )}
        </div>
      ) : (
        <div className="char-card-grid">
          {filteredCharacters.map((char: CharacterSummary) => {
            const flair = resolveOperativeFlair(char.elite_advances);
            return (
            <div
              key={char.id}
              className={`glass-card char-card ${flair.className}`}
              onClick={() => onSelectCharacter(char.id, char.name)}
              id={`char-card-${char.id}`}
            >
              <div className="char-card__glow" />
              {char.portrait_url && (
                <img
                  src={getPortraitThumbUrl(char.portrait_url) || char.portrait_url}
                  alt={char.name}
                  className="char-card__portrait"
                  loading="lazy"
                />
              )}
              <div className="char-card__name">{char.name}</div>
              <div style={{ marginTop: 4, display: 'flex', justifyContent: 'center' }}>
                <OperativeFlairBadge flair={flair} compact />
              </div>
              {gmMode && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2, display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center' }}>
                  <span>Player: <strong>{char.owner_username || char.discord_user_id}</strong></span>
                  {char.chargen_is_migration ? (
                    <span className="badge" style={{ fontSize: '0.62rem', background: 'rgba(56, 189, 248, 0.16)', color: '#7dd3fc', border: '1px solid rgba(56, 189, 248, 0.45)' }}>
                      🔄 Migrated
                    </span>
                  ) : char.chargen_has_manual === true ? (
                    <span className="badge" style={{ fontSize: '0.62rem', background: 'rgba(245, 158, 11, 0.2)', color: '#fcd34d', border: '1px solid rgba(245, 158, 11, 0.45)' }}>
                      ⚠ Manual Entry
                    </span>
                  ) : char.chargen_has_manual === false ? (
                    <span className="badge" style={{ fontSize: '0.62rem', background: 'rgba(34, 197, 94, 0.16)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.4)' }}>
                      ✓ Rolled
                    </span>
                  ) : null}
                </div>
              )}
              <div className="char-card__meta">
                {char.wounds && `♱ ${char.wounds}`}
                {char.psy_rating && ` · ☸ PR ${char.psy_rating}`}
              </div>
            </div>
            );
          })}
        </div>
      )}

      <div
        style={{
          marginTop: 'var(--space-lg)',
          paddingTop: 'var(--space-sm)',
          borderTop: '1px solid rgba(51, 255, 51, 0.12)',
          textAlign: 'center',
          fontSize: '0.72rem',
          color: 'var(--text-muted)',
        }}
      >
        G-1289 Primer · <strong>Public Beta</strong> — Spot a bug or rough edge? Send a screenshot to an Admin/GM on Discord.
      </div>

      {/* Admin Role Management Modal */}
      {isAdmin && showAdminModal && (
        <EditModal title="⚙ Admin — Manage GM & User Roles" onClose={() => setShowAdminModal(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
            {/* Default Discord Roll Channel */}
            <form onSubmit={handleSaveDefaultChannel} style={{
              padding: 'var(--space-sm)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>🎲 Default Discord Roll Channel</div>
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: botOnline ? 'var(--color-success, #4ade80)' : 'var(--color-danger, #ff6b6b)',
                }}>
                  {botOnline ? '● Bot Online' : '● Bot Offline'}
                </span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                All web-sheet rolls post here by default. Players can still pick another channel as a one-time override for individual rolls.
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <ChannelSearchSelect
                  channels={rollChannels}
                  value={defaultRollChannelId}
                  onChange={setDefaultRollChannelId}
                  allowEmptyOption
                  emptyLabel="— No Default Channel —"
                  placeholder="Search Discord channels…"
                  disabled={!botOnline && rollChannels.length === 0}
                  style={{ flex: 1, minWidth: 200 }}
                />
                <button
                  type="submit"
                  className="btn btn--primary"
                  style={{ padding: '6px 12px' }}
                  disabled={savingDefaultChannel}
                >
                  {savingDefaultChannel ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>

            {/* Pre-assign by Discord ID */}
            <form onSubmit={handlePreassign} style={{
              padding: 'var(--space-sm)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>Assign Role by Discord User ID</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                Grant GM or Admin access even before the user logs in for the first time.
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  placeholder="Discord User ID (e.g. 123456789012345678)"
                  value={preassignId}
                  onChange={e => setPreassignId(e.target.value)}
                  style={{ flex: 2, minWidth: 160 }}
                />
                <input
                  className="input"
                  placeholder="Label (optional)"
                  value={preassignName}
                  onChange={e => setPreassignName(e.target.value)}
                  style={{ flex: 1, minWidth: 100 }}
                />
                <select
                  className="input"
                  value={preassignRole}
                  onChange={e => setPreassignRole(e.target.value as UserRole)}
                  style={{ width: 95 }}
                >
                  <option value="gm">GM</option>
                  <option value="admin">Admin</option>
                  <option value="player">Player</option>
                </select>
                <button type="submit" className="btn btn--primary" style={{ padding: '6px 12px' }}>
                  Assign
                </button>
              </div>
            </form>

            {/* Transfer Character Ownership */}
            <form onSubmit={handleTransferOwner} style={{
              padding: 'var(--space-sm)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>Transfer Character Ownership</div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <select
                  className="input"
                  value={transferCharId}
                  onChange={e => setTransferCharId(e.target.value)}
                  style={{ flex: 1, minWidth: 150 }}
                >
                  <option value="">— Select Character —</option>
                  {adminChars.map(c => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.owner_username || c.discord_user_id})
                    </option>
                  ))}
                </select>
                <select
                  className="input"
                  value={transferTargetId}
                  onChange={e => setTransferTargetId(e.target.value)}
                  style={{ flex: 1, minWidth: 140 }}
                >
                  <option value="">— New Owner —</option>
                  {adminUsers.map(u => (
                    <option key={u.discord_id} value={u.discord_id}>
                      {u.username} ({u.discord_id})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={!transferCharId || !transferTargetId}
                  style={{ padding: '6px 12px' }}
                >
                  Transfer
                </button>
              </div>
            </form>

            {/* Registered Users Table */}
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' }}>
                Users ({adminUsers.length})
              </div>
              {loadingUsers ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Loading users...</div>
              ) : adminUsers.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No users found yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '45vh', overflowY: 'auto' }}>
                  {adminUsers.map(u => (
                    <div
                      key={u.discord_id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                          {u.username}
                          {u.discord_id === user.discord_id && (
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 6 }}>(You)</span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          ID: {u.discord_id} · {u.character_count} {u.character_count === 1 ? 'sheet' : 'sheets'}
                          {u.is_env_admin && ' · Env Admin'}
                        </div>
                      </div>
                      <select
                        className="input"
                        value={u.role}
                        disabled={u.is_env_admin || u.discord_id === user.discord_id}
                        onChange={e => handleRoleChange(u.discord_id, e.target.value as UserRole)}
                        style={{ width: 105, padding: '4px 6px', fontSize: '0.8rem' }}
                      >
                        <option value="player">Player</option>
                        <option value="gm">GM</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
            <button className="btn" onClick={() => setShowAdminModal(false)}>Close</button>
          </div>
        </EditModal>
      )}

      {/* Render the static bottom bezel tabs */}
      <TabBar activeTab={'' as any} onTabChange={() => {}} hasPowers={false} />
    </div>
  );
}
