import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CandlestickChart,
  ChevronDown,
  ClipboardList,
  Clock,
  Database,
  ExternalLink,
  Filter,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  MoreHorizontal,
  Network,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  WalletCards,
  X
} from 'lucide-react';
import type { ReactNode } from 'react';
import AuthGate from '@/components/AuthGate';
import OrderBook from '@/components/OrderBook';
import TradeForm, { type LocalOrder } from '@/components/TradeForm';

const SESSION_KEY = 'nexora-demo-wallet';
const WALLETS = [
  { id: 'trader-1', name: 'Trader 1', address: 'nex1a659c2b7d3ae66213d0cbba3c4c371883b825e8a' },
  { id: 'trader-2', name: 'Trader 2', address: 'nex1a9929f6d81d92add22c3f550ffccb89f72d9bdfd' }
] as const;
type Wallet = (typeof WALLETS)[number];
type ThemeMode = 'system' | 'light' | 'dark';
type Section =
  | 'Overview'
  | 'Markets'
  | 'Trade'
  | 'Portfolio'
  | 'Orders'
  | 'Explorer'
  | 'Validators'
  | 'Settings';
const NAV = [
  {
    title: 'Workspace',
    links: [
      { name: 'Overview' as Section, icon: LayoutDashboard },
      { name: 'Markets' as Section, icon: CandlestickChart },
      { name: 'Trade' as Section, icon: ArrowLeftRight }
    ]
  },
  {
    title: 'Manage',
    links: [
      { name: 'Portfolio' as Section, icon: WalletCards },
      { name: 'Orders' as Section, icon: ClipboardList }
    ]
  },
  {
    title: 'Network',
    links: [
      { name: 'Explorer' as Section, icon: Globe },
      { name: 'Validators' as Section, icon: Network }
    ]
  }
];
const MARKETS = [
  {
    symbol: 'NEX/USDT',
    name: 'Nexora',
    price: '100.00',
    change: '+2.45%',
    volume: '1.28M',
    live: true
  },
  {
    symbol: 'BTC/USDT',
    name: 'Bitcoin',
    price: '67,420.18',
    change: '+1.18%',
    volume: '842.6M',
    live: false
  },
  {
    symbol: 'ETH/USDT',
    name: 'Ethereum',
    price: '3,521.60',
    change: '-0.32%',
    volume: '416.2M',
    live: false
  },
  {
    symbol: 'ATOM/USDT',
    name: 'Cosmos',
    price: '8.74',
    change: '+0.86%',
    volume: '28.4M',
    live: false
  },
  {
    symbol: 'SOL/USDT',
    name: 'Solana',
    price: '148.92',
    change: '+3.04%',
    volume: '229.1M',
    live: false
  }
];
const ASSETS = [
  {
    name: 'Nexora',
    symbol: 'NEX',
    amount: '1,250.00',
    price: '$100.00',
    value: '$125,000',
    percent: 70,
    tone: 'mint',
    initial: 'N'
  },
  {
    name: 'Tether USD',
    symbol: 'USDT',
    amount: '25,400.00',
    price: '$1.00',
    value: '$25,400',
    percent: 14,
    tone: 'blue',
    initial: '₮'
  },
  {
    name: 'Bitcoin',
    symbol: 'BTC',
    amount: '0.1842',
    price: '$67,420.18',
    value: '$12,420',
    percent: 7,
    tone: 'orange',
    initial: '₿'
  },
  {
    name: 'Ethereum',
    symbol: 'ETH',
    amount: '3.52',
    price: '$3,521.60',
    value: '$12,396',
    percent: 7,
    tone: 'violet',
    initial: '◆'
  },
  {
    name: 'Cosmos',
    symbol: 'ATOM',
    amount: '580.00',
    price: '$8.74',
    value: '$5,069',
    percent: 3,
    tone: 'indigo',
    initial: 'A'
  }
];
const BLOCKS = [
  {
    height: '1,284,992',
    hash: 'nex1q7…v3kd',
    proposer: 'validator-north',
    tx: '18',
    age: '12 sec ago'
  },
  {
    height: '1,284,991',
    hash: 'nex1m4…b2px',
    proposer: 'validator-east',
    tx: '24',
    age: '18 sec ago'
  },
  {
    height: '1,284,990',
    hash: 'nex1a9…f6zr',
    proposer: 'validator-west',
    tx: '11',
    age: '24 sec ago'
  },
  {
    height: '1,284,989',
    hash: 'nex1c2…h5qw',
    proposer: 'validator-north',
    tx: '31',
    age: '30 sec ago'
  }
];
const VALIDATORS = [
  {
    name: 'Nexora North',
    address: 'nexvaloper1q7…9c2m',
    power: '32.4%',
    commission: '5.0%',
    uptime: '99.98%'
  },
  {
    name: 'Nexora East',
    address: 'nexvaloper1m4…8pxb',
    power: '28.1%',
    commission: '4.5%',
    uptime: '99.95%'
  },
  {
    name: 'Nexora West',
    address: 'nexvaloper1a9…6zrf',
    power: '21.8%',
    commission: '6.0%',
    uptime: '99.91%'
  },
  {
    name: 'Nexora Labs',
    address: 'nexvaloper1c2…5qwh',
    power: '17.7%',
    commission: '7.0%',
    uptime: '99.86%'
  }
];

function shortAddress(value: string) {
  return value.slice(0, 11) + '…' + value.slice(-5);
}
function DemoTag({ children = 'Demo data' }: { children?: ReactNode }) {
  return (
    <span className="demo-tag">
      <i className="status-dot" />
      {children}
    </span>
  );
}
function Heading({
  eyebrow,
  title,
  description,
  action
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action ? <div className="heading-action">{action}</div> : null}
    </div>
  );
}
function Sidebar({
  active,
  onChange,
  mobile,
  onClose,
  onWallet,
  themeMode,
  onThemeChange
}: {
  active: Section;
  onChange: (value: Section) => void;
  mobile: boolean;
  onClose: () => void;
  onWallet: () => void;
}) {
  return (
    <>
      {mobile ? (
        <button className="mobile-scrim" aria-label="Close navigation" onClick={onClose} />
      ) : null}
      <aside className={'sidebar ' + (mobile ? 'sidebar-open' : '')}>
        <div className="brand-lockup">
          <div className="brand-mark">
            N<i />
          </div>
          <div>
            <div className="brand-name">
              nexora<span>.</span>
            </div>
            <div className="brand-caption">BLOCKCHAIN & EXCHANGE</div>
          </div>
          <button className="icon-button sidebar-close" aria-label="Close menu" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <button className="network-switch" onClick={onWallet}>
          <span className="network-symbol">
            <Network size={15} />
          </span>
          <span>
            <strong>Nexora Local</strong>
            <small>
              <i className="status-dot" /> Test environment
            </small>
          </span>
          <ChevronDown size={15} />
        </button>
        <nav className="side-nav" aria-label="Main navigation">
          {NAV.map((group) => (
            <div className="nav-group" key={group.title}>
              <div className="nav-label">{group.title}</div>
              {group.links.map((link) => {
                const Icon = link.icon;
                return (
                  <button
                    key={link.name}
                    className={'nav-link ' + (active === link.name ? 'nav-link-active' : '')}
                    onClick={() => {
                      onChange(link.name);
                      onClose();
                    }}
                    aria-current={active === link.name ? 'page' : undefined}
                  >
                    <Icon size={17} />
                    <span>{link.name}</span>
                    {link.name === 'Orders' ? <span className="nav-count">•</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="chain-status">
            <span className="chain-status-icon">
              <Activity size={15} />
            </span>
            <div>
              <strong>Node runtime</strong>
              <span>
                <i className="status-dot status-dot-muted" /> Not connected
              </span>
            </div>
            <small>API pending</small>
          </div>
          <button
            className={'nav-link settings-link ' + (active === 'Settings' ? 'nav-link-active' : '')}
            onClick={() => {
              onChange('Settings');
              onClose();
            }}
          >
            <Settings size={17} />
            <span>Settings</span>
          </button>
          <div className="sidebar-footer">
            NEXORA PREVIEW <span>v0.1.0</span>
          </div>
        </div>
      </aside>
    </>
  );
}
function Topbar({
  active,
  query,
  setQuery,
  onMenu,
  wallet,
  onWallet,
  themeMode,
  onThemeChange
}: {
  active: Section;
  query: string;
  setQuery: (value: string) => void;
  onMenu: () => void;
  wallet: Wallet | null;
  onWallet: () => void;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
}) {
  return (
    <header className="topbar">
      <button className="icon-button menu-trigger" onClick={onMenu} aria-label="Open navigation">
        <Menu size={19} />
      </button>
      <div className="breadcrumb">
        <span>Workspace</span>
        <span className="breadcrumb-slash">/</span>
        <strong>{active}</strong>
      </div>
      <div className="topbar-tools">
        <label className="global-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search markets, blocks..."
            aria-label="Search markets and blocks"
          />
          <kbd>⌘ K</kbd>
        </label>
        <button
          className="icon-button theme-toggle"
          onClick={() => onThemeChange(themeMode === 'system' ? 'light' : themeMode === 'light' ? 'dark' : 'system')}
          title={'Theme: ' + themeMode + ' (click to change)'}
          aria-label={'Current theme: ' + themeMode + '. Change theme'}
        >
          {themeMode === 'light' ? <Sun size={17} /> : themeMode === 'dark' ? <Moon size={17} /> : <Monitor size={17} />}
        </button>
        <DemoTag>Local preview</DemoTag>
        <button className="icon-button notification-button" aria-label="Notifications">
          <Bell size={17} />
          <i />
        </button>
        <button className="profile-button" onClick={onWallet} aria-label="Open demo wallet">
          <span className="avatar">N</span>
          <span className="profile-label">{wallet ? wallet.name : 'Connect wallet'}</span>
          <ChevronDown size={14} />
        </button>
      </div>
    </header>
  );
}
function WalletMenu({
  wallet,
  open,
  onSelect,
  onDisconnect,
  onClose
}: {
  wallet: Wallet | null;
  open: boolean;
  onSelect: (value: Wallet) => void;
  onDisconnect: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="wallet-popover" role="dialog" aria-label="Local demo wallets">
      <div className="popover-heading">
        <div>
          <strong>Demo wallet</strong>
          <span>Local development only</span>
        </div>
        <button className="icon-button compact-icon" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>
      <p className="wallet-warning">
        Built-in public test identities use publicly derivable keys. Never hold real assets in these
        accounts.
      </p>
      {WALLETS.map((candidate) => (
        <button
          className={'wallet-choice ' + (wallet?.id === candidate.id ? 'wallet-choice-active' : '')}
          key={candidate.id}
          onClick={() => onSelect(candidate)}
        >
          <span className="avatar wallet-avatar">{candidate.name.slice(-1)}</span>
          <span>
            <strong>
              {candidate.name}
              {wallet?.id === candidate.id ? ' · Connected' : ''}
            </strong>
            <small>{shortAddress(candidate.address)}</small>
          </span>
          {wallet?.id === candidate.id ? <b className="wallet-check">✓</b> : null}
        </button>
      ))}
      {wallet ? (
        <button className="disconnect-button" onClick={onDisconnect}>
          <LogOut size={14} /> Disconnect wallet
        </button>
      ) : null}
    </div>
  );
}
function Metric({
  title,
  value,
  note,
  icon,
  tone = 'mint',
  change
}: {
  title: string;
  value: string;
  note: string;
  icon: ReactNode;
  tone?: string;
  change?: string;
}) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{title}</span>
        <span className={'metric-icon metric-icon-' + tone}>{icon}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-bottom">
        {change ? (
          <span className="positive-change">
            <TrendingUp size={13} /> {change}
          </span>
        ) : null}
        <span className="metric-note">{note}</span>
      </div>
    </article>
  );
}
function PriceChart({ compact = false }: { compact?: boolean }) {
  const [range, setRange] = useState('1D');
  return (
    <section className="panel chart-panel">
      <div className="panel-heading chart-heading">
        <div>
          <div className="panel-title">
            NEX / USDT <i className="market-live-dot" />
          </div>
          <div className="chart-price">
            $100.00 <span>+2.45%</span>
          </div>
        </div>
        <div className="chart-tools">
          <DemoTag>Simulated ticker</DemoTag>
          <div className="range-picker">
            {['1H', '1D', '1W', '1M', '1Y', 'ALL'].map((value) => (
              <button
                key={value}
                className={range === value ? 'range-active' : ''}
                onClick={() => setRange(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={'chart-wrap ' + (compact ? 'chart-compact' : '')}>
        <div className="chart-axis">
          <span>104.00</span>
          <span>102.00</span>
          <span>100.00</span>
          <span>98.00</span>
          <span>96.00</span>
        </div>
        <svg
          className="price-chart"
          viewBox="0 0 800 270"
          preserveAspectRatio="none"
          role="img"
          aria-label={'Illustrative NEX price chart, ' + range + ' range'}
        >
          <defs>
            <linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#b8f45b" stopOpacity=".24" />
              <stop offset="100%" stopColor="#b8f45b" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            className="chart-gridline"
            d="M0 20H800 M0 75H800 M0 130H800 M0 185H800 M0 240H800"
          />
          <path
            className="chart-area"
            d="M0 205 C25 198 32 175 59 184 S101 211 132 176 S169 168 195 183 S231 148 258 153 S293 175 321 139 S361 156 385 126 S428 132 450 115 S489 140 520 96 S562 115 584 87 S622 105 646 62 S689 79 710 52 S747 73 773 33 S790 48 800 23 L800 270 L0 270 Z"
          />
          <path
            className="chart-line"
            d="M0 205 C25 198 32 175 59 184 S101 211 132 176 S169 168 195 183 S231 148 258 153 S293 175 321 139 S361 156 385 126 S428 132 450 115 S489 140 520 96 S562 115 584 87 S622 105 646 62 S689 79 710 52 S747 73 773 33 S790 48 800 23"
          />
          <circle className="chart-point" cx="800" cy="23" r="5" />
        </svg>
        <div className="chart-times">
          <span>00:00</span>
          <span>04:00</span>
          <span>08:00</span>
          <span>12:00</span>
          <span>16:00</span>
          <span>20:00</span>
          <span>Now</span>
        </div>
      </div>
      <div className="chart-legend">
        <span>
          <i className="legend-line" /> NEX/USDT
        </span>
        <span>Illustrative preview · not a live price feed</span>
      </div>
    </section>
  );
}
function Banner({
  title,
  detail,
  tag = 'Demo data',
  icon = <Sparkles size={16} />
}: {
  title: string;
  detail: string;
  tag?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="demo-banner">
      <span className="demo-banner-icon">{icon}</span>
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <DemoTag>{tag}</DemoTag>
    </div>
  );
}
function MarketSnapshot({ onMarkets }: { onMarkets: () => void }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <div className="panel-title">Market watch</div>
          <div className="panel-subtitle">Tracked assets</div>
        </div>
        <button className="text-button" onClick={onMarkets}>
          View markets <ArrowUpRight size={14} />
        </button>
      </div>
      <div className="market-watch-list">
        {MARKETS.slice(0, 4).map((market) => (
          <button className="market-watch-row" key={market.symbol} onClick={onMarkets}>
            <span
              className={'coin-mark coin-' + (market.symbol.split('/')[0] ?? 'asset').toLowerCase()}
            >
              {market.symbol.slice(0, 1)}
            </span>
            <span className="market-watch-name">
              <strong>{market.symbol}</strong>
              <small>{market.name}</small>
            </span>
            <span className="market-watch-price">
              <strong>{'$' + market.price}</strong>
              <small
                className={market.change.startsWith('+') ? 'positive-change' : 'negative-change'}
              >
                {market.change}
              </small>
            </span>
            <Star size={14} className="watch-star" />
          </button>
        ))}
      </div>
      <div className="preview-note">
        <i className="status-dot" /> Only NEX/USDT connects to the local simulated book.
      </div>
    </section>
  );
}
function ActivityPanel() {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <div className="panel-title">Recent activity</div>
          <div className="panel-subtitle">Example session events</div>
        </div>
        <MoreHorizontal size={18} className="muted-icon" />
      </div>
      <div className="activity-list">
        {[
          { kind: 'Order submitted', detail: 'Buy 0.40 NEX · NEX/USDT', time: 'Today, 10:42' },
          {
            kind: 'Wallet connected',
            detail: 'Trader 1 · Local test account',
            time: 'Today, 09:18'
          },
          { kind: 'Market viewed', detail: 'NEX/USDT · Demo feed', time: 'Yesterday' }
        ].map((row, index) => (
          <div className="activity-row" key={row.kind}>
            <span className={'activity-icon activity-icon-' + index}>
              {index === 0 ? (
                <ArrowUpRight size={15} />
              ) : index === 1 ? (
                <WalletCards size={15} />
              ) : (
                <CandlestickChart size={15} />
              )}
            </span>
            <div className="activity-copy">
              <strong>{row.kind}</strong>
              <span>{row.detail}</span>
            </div>
            <div className="activity-meta">
              <span>{row.time}</span>
              <small>Preview</small>
            </div>
          </div>
        ))}
      </div>
      <div className="panel-footnote">Not chain history.</div>
    </section>
  );
}
function NetworkCard({ onClick }: { onClick: () => void }) {
  return (
    <section className="network-card">
      <div className="network-card-top">
        <Globe size={16} />
        <DemoTag>Preview</DemoTag>
      </div>
      <strong>Nexora network</strong>
      <p>Sample chain statistics for the local prototype.</p>
      <div className="network-stats">
        <span>
          <small>Latest block</small>
          <b>#1,284,992</b>
        </span>
        <span>
          <small>Block time</small>
          <b>~6.0 sec</b>
        </span>
      </div>
      <button className="network-link" onClick={onClick}>
        Open explorer <ArrowUpRight size={14} />
      </button>
    </section>
  );
}
function Overview({ onSection }: { onSection: (value: Section) => void }) {
  return (
    <>
      <Heading
        eyebrow="BLOCKCHAIN & DIGITAL ASSETS"
        title="Welcome to Nexora"
        description="Explore your blockchain workspace, network tools and exchange preview."
        action={
          <button className="button button-secondary" onClick={() => onSection('Markets')}>
            <CandlestickChart size={16} /> Explore markets
          </button>
        }
      />
      <Banner
        title="You’re viewing a local prototype"
        detail="Balances, market prices, chart and network data are illustrative preview values."
      />
      <div className="metric-grid">
        <Metric
          title="Portfolio value"
          value="$180,285.23"
          change="+4.82%"
          note="24h · sample data"
          icon={<WalletCards size={17} />}
        />
        <Metric
          title="NEX price"
          value="$100.00"
          change="+2.45%"
          note="24h · simulated"
          icon={<TrendingUp size={17} />}
          tone="blue"
        />
        <Metric
          title="Open orders"
          value="—"
          note="Local session only"
          icon={<ClipboardList size={17} />}
          tone="violet"
        />
        <Metric
          title="Network height"
          value="1,284,992"
          note="Preview only"
          icon={<Database size={17} />}
          tone="orange"
        />
      </div>
      <div className="overview-grid">
        <div className="overview-main">
          <PriceChart compact />
          <ActivityPanel />
        </div>
        <div className="overview-aside">
          <MarketSnapshot onMarkets={() => onSection('Markets')} />
          <PortfolioSummary onPortfolio={() => onSection('Portfolio')} />
          <NetworkCard onClick={() => onSection('Explorer')} />
        </div>
      </div>
    </>
  );
}
function PortfolioSummary({ onPortfolio }: { onPortfolio: () => void }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <div className="panel-title">Portfolio allocation</div>
          <div className="panel-subtitle">Sample wallet balance</div>
        </div>
        <button
          className="icon-button compact-icon"
          onClick={onPortfolio}
          aria-label="Open portfolio"
        >
          <ArrowUpRight size={16} />
        </button>
      </div>
      <div className="allocation-total">
        <strong>$180,285</strong>
        <span>Estimated total value</span>
      </div>
      <div className="allocation-bar">
        {ASSETS.map((asset) => (
          <i
            key={asset.symbol}
            className={'allocation-' + asset.tone}
            style={{ width: asset.percent + '%' }}
          />
        ))}
      </div>
      <div className="allocation-legend">
        {ASSETS.slice(0, 3).map((asset) => (
          <span key={asset.symbol}>
            <i className={'allocation-dot allocation-' + asset.tone} />
            {asset.symbol}
            <b>{asset.percent}%</b>
          </span>
        ))}
      </div>
      <button className="panel-action-link" onClick={onPortfolio}>
        View portfolio <ArrowUpRight size={14} />
      </button>
    </section>
  );
}
function MarketsView({ query, onTrade }: { query: string; onTrade: () => void }) {
  const [filter, setFilter] = useState('All assets');
  const rows = useMemo(
    () =>
      MARKETS.filter((item) => {
        const queryMatch = (item.symbol + item.name).toLowerCase().includes(query.toLowerCase());
        const filterMatch =
          filter === 'All assets' ||
          (filter === 'Tradable' ? item.live : item.change.startsWith('+'));
        return queryMatch && filterMatch;
      }),
    [query, filter]
  );
  return (
    <>
      <Heading
        eyebrow="Markets"
        title="Explore markets"
        description="Track price movements and liquidity across the Nexora preview."
        action={
          <button className="button button-secondary" onClick={onTrade}>
            <ArrowLeftRight size={16} /> Open trading terminal
          </button>
        }
      />
      <Banner
        title="Market data is a UI preview"
        detail="Only NEX/USDT is connected to the simulated local order book. Other tickers are illustrative."
        tag="Simulated feed"
        icon={<CandlestickChart size={16} />}
      />
      <div className="market-stats-strip">
        <span>
          <small>Tracked markets</small>
          <b>05</b>
        </span>
        <span>
          <small>Tradable pairs</small>
          <b>01</b>
        </span>
        <span>
          <small>24h demo volume</small>
          <b>$1.28M</b>
        </span>
        <span>
          <small>Market state</small>
          <b>
            <i className="status-dot" /> Local only
          </b>
        </span>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <div className="panel-title">All markets</div>
            <div className="panel-subtitle">{rows.length} assets in this view</div>
          </div>
          <label className="select-wrap">
            <Filter size={14} />
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label="Filter market list"
            >
              <option>All assets</option>
              <option>Tradable</option>
              <option>Gainers</option>
            </select>
            <ChevronDown size={13} />
          </label>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Asset / pair</th>
                <th>Last price</th>
                <th>24h change</th>
                <th>24h volume</th>
                <th>Availability</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((market) => (
                <tr key={market.symbol}>
                  <td>
                    <div className="asset-cell">
                      <span
                        className={
                          'coin-mark coin-' + (market.symbol.split('/')[0] ?? 'asset').toLowerCase()
                        }
                      >
                        {market.symbol.slice(0, 1)}
                      </span>
                      <span>
                        <strong>{market.symbol}</strong>
                        <small>{market.name}</small>
                      </span>
                    </div>
                  </td>
                  <td className="numeric-cell">{'$' + market.price}</td>
                  <td
                    className={
                      (market.change.startsWith('+') ? 'positive-change' : 'negative-change') +
                      ' numeric-cell'
                    }
                  >
                    {market.change}
                  </td>
                  <td className="numeric-cell">{market.volume}</td>
                  <td>
                    <span className={'availability ' + (market.live ? 'availability-live' : '')}>
                      <i />
                      {market.live ? 'Live demo' : 'Preview'}
                    </span>
                  </td>
                  <td>
                    <button
                      className={
                        market.live ? 'table-action' : 'table-action table-action-disabled'
                      }
                      onClick={market.live ? onTrade : undefined}
                      disabled={!market.live}
                    >
                      {market.live ? 'Trade' : 'Preview'}
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td className="empty-table" colSpan={6}>
                    {'No market matches: ' + query}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="table-footnote">
          Illustrative prices · not live quotes or investment data.
        </div>
      </section>
      <PriceChart compact />
    </>
  );
}
function TradeView({
  wallet,
  onOrderAdded,
  confirmOrders
}: {
  wallet: Wallet | null;
  onOrderAdded: (order: LocalOrder) => void;
  confirmOrders: boolean;
}) {
  return (
    <>
      <Heading
        eyebrow="Exchange"
        title="Trade NEX"
        description="Place a simulated limit order against the local demo book."
        action={<DemoTag>Local order book</DemoTag>}
      />
      <div className="trade-market-strip">
        <div className="trade-pair">
          <span className="coin-mark coin-nex">N</span>
          <strong>NEX / USDT</strong>
          <ChevronDown size={14} />
        </div>
        <span className="trade-pair-price">
          $100.00 <small>+2.45%</small>
        </span>
        <span>
          <small>24h high</small>
          <b>$102.40</b>
        </span>
        <span>
          <small>24h low</small>
          <b>$97.18</b>
        </span>
        <span>
          <small>24h volume</small>
          <b>1.28M NEX</b>
        </span>
        <DemoTag />
      </div>
      <div className="trade-grid">
        <div className="trade-main">
          <PriceChart />
          <OrderBook />
        </div>
        <div className="trade-sidebar">
          <TradeForm
            walletAddress={wallet?.address ?? null}
            onOrderAdded={onOrderAdded}
            confirmOrders={confirmOrders}
          />
          <section className="panel depth-summary">
            <div className="panel-heading">
              <div>
                <div className="panel-title">Market details</div>
                <div className="panel-subtitle">NEX/USDT · simulated</div>
              </div>
              <MoreHorizontal size={17} />
            </div>
            <div className="detail-row">
              <span>Spread</span>
              <strong>
                0.20 <small>0.20%</small>
              </strong>
            </div>
            <div className="detail-row">
              <span>Best bid</span>
              <strong className="positive-change">99.90</strong>
            </div>
            <div className="detail-row">
              <span>Best ask</span>
              <strong className="negative-change">100.10</strong>
            </div>
            <div className="depth-meter">
              <span style={{ width: '57%' }} />
              <i />
            </div>
            <div className="depth-legend">
              <span className="positive-change">57% bids</span>
              <span className="negative-change">43% asks</span>
            </div>
            <div className="panel-footnote">Seeded demo depth.</div>
          </section>
        </div>
      </div>
    </>
  );
}
function PortfolioView({ wallet }: { wallet: Wallet | null }) {
  const [hide, setHide] = useState(false);
  return (
    <>
      <Heading
        eyebrow="Wallet"
        title="Portfolio"
        description="A sample view of token balances and allocation."
        action={
          <button className="button button-secondary" onClick={() => setHide((value) => !value)}>
            {hide ? 'Show balances' : 'Hide balances'}
          </button>
        }
      />
      <Banner
        title="Preview balances"
        detail="Fixed sample values, not read from your connected demo wallet."
        icon={<WalletCards size={16} />}
      />
      <section className="portfolio-hero panel">
        <div className="portfolio-hero-copy">
          <span className="eyebrow">TOTAL ESTIMATED VALUE</span>
          <strong>{hide ? '••••••••' : '$180,285.23'}</strong>
          <span className="positive-change">
            <TrendingUp size={14} /> +$8,302.41 <small>(+4.82%) this week</small>
          </span>
        </div>
        <div className="portfolio-hero-side">
          <span className="eyebrow">WALLET SESSION</span>
          <div className="session-wallet">
            <span className="avatar">N</span>
            <span>
              <strong>{wallet ? wallet.name : 'Not connected'}</strong>
              <small>
                {wallet ? shortAddress(wallet.address) : 'Connect a local demo account'}
              </small>
            </span>
          </div>
        </div>
      </section>
      <div className="portfolio-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <div className="panel-title">Your assets</div>
              <div className="panel-subtitle">Sample token balances</div>
            </div>
            <button className="button button-quiet">
              <Plus size={15} /> Add asset
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Balance</th>
                  <th>Price</th>
                  <th>Value</th>
                  <th>Allocation</th>
                </tr>
              </thead>
              <tbody>
                {ASSETS.map((asset) => (
                  <tr key={asset.symbol}>
                    <td>
                      <div className="asset-cell">
                        <span className={'coin-mark coin-' + asset.symbol.toLowerCase()}>
                          {asset.initial}
                        </span>
                        <span>
                          <strong>{asset.name}</strong>
                          <small>{asset.symbol}</small>
                        </span>
                      </div>
                    </td>
                    <td className="numeric-cell">
                      {hide ? '••••' : asset.amount + ' ' + asset.symbol}
                    </td>
                    <td className="numeric-cell">{asset.price}</td>
                    <td className="numeric-cell">{hide ? '••••' : asset.value}</td>
                    <td>
                      <div className="allocation-cell">
                        {asset.percent}%
                        <i>
                          <b
                            className={'allocation-' + asset.tone}
                            style={{ width: asset.percent + '%' }}
                          />
                        </i>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-footnote">Sample asset list for interface preview.</div>
        </section>
        <section className="panel allocation-panel">
          <div className="panel-heading">
            <div>
              <div className="panel-title">Allocation</div>
              <div className="panel-subtitle">By estimated value</div>
            </div>
          </div>
          <div className="donut-wrap">
            <div className="donut-chart">
              <div>
                <strong>{hide ? '•••' : '$180k'}</strong>
                <span>Total value</span>
              </div>
            </div>
          </div>
          <div className="allocation-list">
            {ASSETS.map((asset) => (
              <div key={asset.symbol}>
                <span>
                  <i className={'allocation-dot allocation-' + asset.tone} />
                  {asset.name}
                </span>
                <b>{asset.percent}%</b>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="action-cards">
        <button className="action-card">
          <span className="action-card-icon action-in">
            <ArrowDownLeft size={17} />
          </span>
          <span>
            <strong>Receive assets</strong>
            <small>Wallet integration coming later</small>
          </span>
          <ArrowUpRight size={15} />
        </button>
        <button className="action-card">
          <span className="action-card-icon action-out">
            <ArrowUpRight size={17} />
          </span>
          <span>
            <strong>Send assets</strong>
            <small>Chain transactions unavailable</small>
          </span>
          <ArrowUpRight size={15} />
        </button>
      </div>
    </>
  );
}
function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">{icon}</span>
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}
function OrdersView({ orders }: { orders: LocalOrder[] }) {
  const [tab, setTab] = useState('Open orders');
  return (
    <>
      <Heading
        eyebrow="Trading"
        title="Orders"
        description="Review orders created in this browser session."
        action={<DemoTag>Session only</DemoTag>}
      />
      <Banner
        title="Orders are simulated in memory"
        detail="Submitted orders are not persisted, matched, settled, or recorded on chain."
        tag="Local only"
        icon={<ClipboardList size={16} />}
      />
      <section className="panel">
        <div className="panel-heading">
          <div className="tabs">
            <button
              className={tab === 'Open orders' ? 'tab-active' : ''}
              onClick={() => setTab('Open orders')}
            >
              Open orders <span>{orders.length}</span>
            </button>
            <button
              className={tab === 'Order history' ? 'tab-active' : ''}
              onClick={() => setTab('Order history')}
            >
              Order history
            </button>
          </div>
          <button className="button button-quiet" disabled>
            <Filter size={14} /> Filter
          </button>
        </div>
        {tab === 'Open orders' ? (
          orders.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pair</th>
                    <th>Type</th>
                    <th>Side</th>
                    <th>Price</th>
                    <th>Amount</th>
                    <th>Created</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.orderId}>
                      <td>
                        <strong>NEX/USDT</strong>
                      </td>
                      <td>Limit</td>
                      <td className={order.side === 'BUY' ? 'positive-change' : 'negative-change'}>
                        {order.side}
                      </td>
                      <td>{order.price.toFixed(2)} USDT</td>
                      <td>{order.amount.toFixed(4)} NEX</td>
                      <td>{order.createdAt}</td>
                      <td>
                        <span className="availability">
                          <i />
                          Simulated
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<ClipboardList size={20} />}
              title="No open orders"
              detail="Place a simulated limit order on NEX/USDT and it will appear here for this session."
            />
          )
        ) : (
          <EmptyState
            icon={<Clock size={20} />}
            title="No order history yet"
            detail="Only orders from the current browser session are listed here."
          />
        )}
        <div className="table-footnote">Cancel and settlement endpoints are not available.</div>
      </section>
      <ActivityPanel />
    </>
  );
}
function ExplorerView({ query }: { query: string }) {
  const [tab, setTab] = useState('Blocks');
  const rows = BLOCKS.filter((row) =>
    (row.height + row.hash + row.proposer).toLowerCase().includes(query.toLowerCase())
  );
  return (
    <>
      <Heading
        eyebrow="Nexora network"
        title="Block explorer"
        description="Inspect a sample view of chain activity and network state."
        action={<DemoTag>Explorer preview</DemoTag>}
      />
      <Banner
        title="Explorer API is not connected"
        detail="Rows below are illustrative sample records, not verified chain data."
        tag="Preview only"
        icon={<Globe size={16} />}
      />
      <div className="metric-grid">
        <Metric
          title="Latest block"
          value="1,284,992"
          note="Sample height"
          icon={<Database size={17} />}
        />
        <Metric
          title="Block time"
          value="6.0 sec"
          note="Illustrative"
          icon={<Clock size={17} />}
          tone="blue"
        />
        <Metric
          title="Transactions"
          value="18"
          note="Sample block"
          icon={<ArrowLeftRight size={17} />}
          tone="violet"
        />
        <Metric
          title="Network status"
          value="Preview"
          note="No live RPC"
          icon={<Activity size={17} />}
          tone="orange"
        />
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div className="tabs">
            <button
              className={tab === 'Blocks' ? 'tab-active' : ''}
              onClick={() => setTab('Blocks')}
            >
              Blocks
            </button>
            <button
              className={tab === 'Transactions' ? 'tab-active' : ''}
              onClick={() => setTab('Transactions')}
            >
              Transactions
            </button>
          </div>
          <span className="explorer-hint">
            <Search size={14} /> Search filters preview records
          </span>
        </div>
        {tab === 'Blocks' ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Height</th>
                  <th>Block hash</th>
                  <th>Proposer</th>
                  <th>Transactions</th>
                  <th>Age</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.height}>
                    <td>
                      <button className="inline-link">{row.height}</button>
                    </td>
                    <td className="mono-text">{row.hash}</td>
                    <td>{row.proposer}</td>
                    <td>{row.tx}</td>
                    <td>{row.age}</td>
                    <td>
                      <ExternalLink size={14} />
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty-table">
                      {'No sample blocks match: ' + query}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<ArrowLeftRight size={20} />}
            title="Transaction preview unavailable"
            detail="A transaction query endpoint is not implemented yet."
          />
        )}
        <div className="table-footnote">
          Sample data is not cryptographically verified and is not a live explorer.
        </div>
      </section>
      <section className="panel endpoint-panel">
        <div className="panel-title">Network endpoints</div>
        <div className="endpoint-row">
          <span>Dashboard API</span>
          <code>/api/v1/orderbook</code>
          <span className="availability availability-live">
            <i />
            Available locally
          </span>
        </div>
        <div className="endpoint-row">
          <span>Cosmos SDK RPC</span>
          <code>{chainRpcLabel}</code>
          <span className={'availability ' + (chainStatus?.connected ? 'availability-live' : '')}>
            <i />
            {chainStatus?.connected ? 'Connected' : chainStatus?.configured ? 'Offline' : 'Not configured'}
          </span>
        </div>
        {chainStatus?.error ? (
          <p className="table-footnote">{chainStatus.error}</p>
        ) : null}
        <div className="endpoint-row">
          <span>Explorer API</span>
          <code>Not implemented</code>
          <span className="availability">
            <i />
            Preview only
          </span>
        </div>
      </section>
    </>
  );
}
function ValidatorsView() {
  return (
    <>
      <Heading
        eyebrow="Nexora network"
        title="Validators"
        description="A preview of validator discovery and network participation."
        action={<DemoTag>Not connected</DemoTag>}
      />
      <Banner
        title="Validator data is illustrative"
        detail="The Cosmos SDK migration is not connected, so these are not consensus participants."
        tag="Sample set"
        icon={<ShieldCheck size={16} />}
      />
      <div className="metric-grid">
        <Metric
          title="Validators"
          value="04"
          note="Illustrative set"
          icon={<Network size={17} />}
        />
        <Metric
          title="Voting power"
          value="100.0%"
          note="Sample distribution"
          icon={<ShieldCheck size={17} />}
          tone="blue"
        />
        <Metric
          title="Average uptime"
          value="99.92%"
          note="Preview values"
          icon={<Activity size={17} />}
          tone="violet"
        />
        <Metric
          title="Active set"
          value="04 / 04"
          note="Not chain verified"
          icon={<Globe size={17} />}
          tone="orange"
        />
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <div className="panel-title">Validator set</div>
            <div className="panel-subtitle">Illustrative network operators</div>
          </div>
          <button className="button button-quiet" disabled>
            <Filter size={14} /> Filter
          </button>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Validator</th>
                <th>Status</th>
                <th>Voting power</th>
                <th>Commission</th>
                <th>Uptime</th>
              </tr>
            </thead>
            <tbody>
              {VALIDATORS.map((row) => (
                <tr key={row.name}>
                  <td>
                    <div className="validator-cell">
                      <span className="validator-avatar">{row.name.slice(7, 9)}</span>
                      <span>
                        <strong>{row.name}</strong>
                        <small>{row.address}</small>
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className="availability availability-live">
                      <i />
                      Active
                    </span>
                  </td>
                  <td>{row.power}</td>
                  <td>{row.commission}</td>
                  <td>{row.uptime}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="table-footnote">
          Staking, delegation, slashing and consensus queries are unavailable.
        </div>
      </section>
      <div className="validator-callout">
        <BookOpen size={17} />
        <div>
          <strong>About the network migration</strong>
          <p>
            Validator records become meaningful once the CometBFT node and chain API are running and
            verified.
          </p>
        </div>
      </div>
    </>
  );
}
function SettingRow({
  title,
  detail,
  checked,
  onChange
}: {
  title: string;
  detail: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="setting-row">
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        className={'toggle-switch ' + (checked ? 'toggle-on' : '')}
        onClick={onChange}
      >
        <i />
      </button>
    </div>
  );
}
type ChainRpcStatus = {
  configured: boolean;
  connected: boolean;
  chainId: string | null;
  latestBlockHeight: string | null;
  error: string | null;
};

function SettingsView({
  wallet,
  onWallet,
  compact,
  notifications,
  confirm,
  themeMode,
  onThemeChange,
  onCompact,
  onNotifications,
  onConfirm
}: {
  wallet: Wallet | null;
  onWallet: () => void;
  compact: boolean;
  notifications: boolean;
  confirm: boolean;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onCompact: () => void;
  onNotifications: () => void;
  onConfirm: () => void;
}) {
  const [chainStatus, setChainStatus] = useState<ChainRpcStatus | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function refreshChainStatus() {
      try {
        const response = await fetch('/api/network/status', { cache: 'no-store' });
        if (!response.ok) throw new Error('Network status request failed');
        const status = (await response.json()) as ChainRpcStatus;
        if (!cancelled) setChainStatus(status);
      } catch {
        if (!cancelled) {
          setChainStatus({
            configured: false,
            connected: false,
            chainId: null,
            latestBlockHeight: null,
            error: 'Unable to load network status'
          });
        }
      }
    }

    void refreshChainStatus();
    const interval = window.setInterval(() => void refreshChainStatus(), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  const chainRpcLabel = !chainStatus
    ? 'Checking…'
    : !chainStatus.configured
      ? 'Not configured'
      : chainStatus.connected
        ? chainStatus.chainId + ' · height ' + chainStatus.latestBlockHeight
        : 'Configured · offline';

  return (
    <>
      <Heading
        eyebrow="Preferences"
        title="Settings"
        description="Manage this dashboard preview and local session preferences."
        action={<DemoTag>Browser session</DemoTag>}
      />
      <div className="settings-layout">
        <nav className="settings-nav">
          <a className="settings-nav-active" href="#preferences">
            Preferences
          </a>
          <a href="#wallet">Wallet session</a>
          <a href="#about">About Nexora</a>
        </nav>
        <div className="settings-content">
          <section className="panel settings-panel" id="preferences">
            <div className="panel-heading">
              <div>
                <div className="panel-title">Interface preferences</div>
                <div className="panel-subtitle">
                  Preferences apply during this dashboard session.
                </div>
              </div>
            </div>
            <div className="setting-row theme-setting-row">
              <div>
                <strong>Color theme</strong>
                <span>Choose light, dark or follow your operating system.</span>
              </div>
              <div className="theme-options" role="group" aria-label="Color theme">
                {(['system', 'light', 'dark'] as const).map((mode) => (
                  <button
                    key={mode}
                    className={'theme-option ' + (themeMode === mode ? 'theme-option-active' : '')}
                    aria-pressed={themeMode === mode}
                    onClick={() => onThemeChange(mode)}
                  >
                    {mode === 'system' ? <Monitor size={13} /> : mode === 'light' ? <Sun size={13} /> : <Moon size={13} />}
                    {mode[0].toUpperCase() + mode.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <SettingRow
              title="Compact tables"
              detail="Reduce row spacing in data tables."
              checked={compact}
              onChange={onCompact}
            />
            <SettingRow
              title="In-app notifications"
              detail="Show local order submission feedback."
              checked={notifications}
              onChange={onNotifications}
            />
            <SettingRow
              title="Confirm simulated orders"
              detail="Keep confirmation before local order submission."
              checked={confirm}
              onChange={onConfirm}
            />
          </section>
          <section className="panel settings-panel" id="wallet">
            <div className="panel-heading">
              <div>
                <div className="panel-title">Wallet session</div>
                <div className="panel-subtitle">Development-only test identity</div>
              </div>
              <button className="button button-secondary" onClick={onWallet}>
                {wallet ? 'Change wallet' : 'Connect wallet'}
              </button>
            </div>
            <div className="settings-wallet">
              <span className="avatar">N</span>
              <span>
                <strong>{wallet ? wallet.name : 'No wallet connected'}</strong>
                <small>{wallet ? wallet.address : 'Choose a built-in local test account.'}</small>
              </span>
              <DemoTag>Test key</DemoTag>
            </div>
            <div className="wallet-warning settings-warning">
              Public test keys must never hold real funds. No external wallet or chain signing is
              connected.
            </div>
          </section>
          <section className="panel settings-panel" id="about">
            <div className="panel-heading">
              <div>
                <div className="panel-title">About this preview</div>
                <div className="panel-subtitle">Nexora exchange dashboard shell</div>
              </div>
              <span className="version-badge">v0.1.0</span>
            </div>
            <div className="settings-facts">
              <span>
                Environment<strong>Local development</strong>
              </span>
              <span>
                Order market<strong>NEX/USDT simulated</strong>
              </span>
              <span>
                Cosmos SDK RPC<strong>{chainStatus?.connected ? 'Connected · ' + chainStatus.chainId : chainStatus?.configured ? 'Configured, offline' : 'Not configured'}</strong>
              </span>
              <span>
                Build channel<strong>Prototype UI</strong>
              </span>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  if (!message) return null;
  return (
    <div className="toast" role="status">
      <span>
        <ShieldCheck size={16} />
      </span>
      <div>
        <strong>Local order submitted</strong>
        <small>{message}</small>
      </div>
      <button className="icon-button compact-icon" onClick={onClose} aria-label="Dismiss">
        <X size={15} />
      </button>
    </div>
  );
}
export default function TradingDashboard() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [section, setSection] = useState<Section>('Overview');
  const [query, setQuery] = useState('');
  const [orders, setOrders] = useState<LocalOrder[]>([]);
  const [toast, setToast] = useState('');
  const [compactTables, setCompactTables] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [confirmOrders, setConfirmOrders] = useState(true);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  useEffect(() => {
    const id = window.sessionStorage.getItem(SESSION_KEY);
    setWallet(WALLETS.find((item) => item.id === id) ?? null);
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const applyTheme = () => {
      document.documentElement.dataset.theme = themeMode === 'system' ? (media.matches ? 'light' : 'dark') : themeMode;
    };
    applyTheme();
    if (themeMode === 'system') {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
  }, [themeMode]);
  function changeTheme(mode: ThemeMode) {
    window.localStorage.setItem('nexora-theme', mode);
    setThemeMode(mode);
  }
  useEffect(() => {
    const saved = window.localStorage.getItem('nexora-theme');
    if (saved === 'system' || saved === 'light' || saved === 'dark') setThemeMode(saved);
  }, []);
  function chooseWallet(item: Wallet) {
    window.sessionStorage.setItem(SESSION_KEY, item.id);
    setWallet(item);
    setWalletOpen(false);
  }
  function disconnectWallet() {
    window.sessionStorage.removeItem(SESSION_KEY);
    setWallet(null);
    setWalletOpen(false);
  }
  function addOrder(order: LocalOrder) {
    setOrders((items) => [order, ...items]);
    if (notifications) {
      setToast(
        order.side + ' ' + order.amount.toFixed(4) + ' NEX · ' + order.price.toFixed(2) + ' USDT'
      );
      window.setTimeout(() => setToast(''), 5000);
    }
  }
  function content() {
    if (section === 'Markets')
      return <MarketsView query={query} onTrade={() => setSection('Trade')} />;
    if (section === 'Trade')
      return <TradeView wallet={wallet} onOrderAdded={addOrder} confirmOrders={confirmOrders} />;
    if (section === 'Portfolio') return <PortfolioView wallet={wallet} />;
    if (section === 'Orders') return <OrdersView orders={orders} />;
    if (section === 'Explorer') return <ExplorerView query={query} />;
    if (section === 'Validators') return <ValidatorsView />;
    if (section === 'Settings')
      return (
        <SettingsView
          wallet={wallet}
          onWallet={() => setWalletOpen(true)}
          compact={compactTables}
          notifications={notifications}
          confirm={confirmOrders}
          themeMode={themeMode}
          onThemeChange={changeTheme}
          onCompact={() => setCompactTables((value) => !value)}
          onNotifications={() => setNotifications((value) => !value)}
          onConfirm={() => setConfirmOrders((value) => !value)}
        />
      );
    return <Overview onSection={setSection} />;
  }
  return (
    <AuthGate>
      <div className={'app-shell ' + (compactTables ? 'compact-tables' : '')}>
        <Sidebar
          active={section}
          onChange={setSection}
          mobile={mobile}
          onClose={() => setMobile(false)}
          onWallet={() => setWalletOpen(true)}
        />
        <div className="app-main">
          <Topbar
            active={section}
            query={query}
            setQuery={setQuery}
            onMenu={() => setMobile(true)}
            wallet={wallet}
            onWallet={() => setWalletOpen((value) => !value)}
            themeMode={themeMode}
            onThemeChange={changeTheme}
          />
          <main className="page-content">
            {content()}
            <footer className="page-footer">
              <span>© 2026 Nexora</span>
              <span>
                <i className="status-dot" /> Local development preview
              </span>
              <button>
                <span className="help-icon">?</span> Help center
              </button>
            </footer>
          </main>
        </div>
        <WalletMenu
          wallet={wallet}
          open={walletOpen}
          onSelect={chooseWallet}
          onDisconnect={disconnectWallet}
          onClose={() => setWalletOpen(false)}
        />
        <Toast message={toast} onClose={() => setToast('')} />
      </div>
    </AuthGate>
  );
}
