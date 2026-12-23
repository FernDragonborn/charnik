<script lang="ts" module>
	// The app's icon set: Lucide (ISC), one component so a caller writes `<Icon name="x" />` and never
	// touches an import per glyph — and so a name that comes from DATA (a dialog's `badge`, a draft's
	// kind, a translate status) can pick an icon the same way a literal does.
	//
	// Why icons are DRAWN and never typed as a font character (UBUG-19): a glyph is at the mercy of
	// whatever font resolves it. Three failure modes hit for real here — a small filled glyph with no
	// vertical stem rasterises to a blob (`◆` at cue size), a glyph missing from the app's fonts is
	// substituted by the OS (so the same button is a line drawing on one machine and a colour emoji on
	// another), and a substituted glyph brings its own metrics, so it sits off the text baseline.
	//
	// Keep the keys spelled as Lucide spells them: one name per fact, and the icon is then findable at
	// lucide.dev without a translation table. THREE glyphs stay hand-drawn and are NOT here, because
	// no set has them — `DamageIcon` (the thirteen damage types), `DiceIcon` (a d20 with a d4) and
	// `EyeIcon` (its open/closed pair is the toggle). Each carries `class="hand-drawn"`, which is what
	// the global baseline rule in components.css looks for: a drawn glyph that misses it sits on the
	// text baseline and floats above its own label.
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Award from '@lucide/svelte/icons/award';
	import Activity from '@lucide/svelte/icons/activity';
	import Backpack from '@lucide/svelte/icons/backpack';
	import List from '@lucide/svelte/icons/list';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Bot from '@lucide/svelte/icons/bot';
	import Bug from '@lucide/svelte/icons/bug';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import Circle from '@lucide/svelte/icons/circle';
	import Coins from '@lucide/svelte/icons/coins';
	import Delete from '@lucide/svelte/icons/delete';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleDot from '@lucide/svelte/icons/circle-dot';
	import CircleMinus from '@lucide/svelte/icons/circle-minus';
	import CirclePlus from '@lucide/svelte/icons/circle-plus';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import CornerDownLeft from '@lucide/svelte/icons/corner-down-left';
	import CornerDownRight from '@lucide/svelte/icons/corner-down-right';
	import Download from '@lucide/svelte/icons/download';
	import Flag from '@lucide/svelte/icons/flag';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import FlameKindling from '@lucide/svelte/icons/flame-kindling';
	import Folder from '@lucide/svelte/icons/folder';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import Infinity_ from '@lucide/svelte/icons/infinity';
	import Info from '@lucide/svelte/icons/info';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Minus from '@lucide/svelte/icons/minus';
	import Footprints from '@lucide/svelte/icons/footprints';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Moon from '@lucide/svelte/icons/moon';
	import SunMoon from '@lucide/svelte/icons/sun-moon';
	import PawPrint from '@lucide/svelte/icons/paw-print';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Power from '@lucide/svelte/icons/power';
	import Recycle from '@lucide/svelte/icons/recycle';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import Save from '@lucide/svelte/icons/save';
	import Search from '@lucide/svelte/icons/search';
	import Settings from '@lucide/svelte/icons/settings';
	import Shield from '@lucide/svelte/icons/shield';
	import Skull from '@lucide/svelte/icons/skull';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Star from '@lucide/svelte/icons/star';
	import Sun from '@lucide/svelte/icons/sun';
	import Swords from '@lucide/svelte/icons/swords';
	import Table2 from '@lucide/svelte/icons/table-2';
	import Target from '@lucide/svelte/icons/target';
	import Tent from '@lucide/svelte/icons/tent';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Timer from '@lucide/svelte/icons/timer';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Upload from '@lucide/svelte/icons/upload';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Users from '@lucide/svelte/icons/users';
	import LogIn from '@lucide/svelte/icons/log-in';
	import X from '@lucide/svelte/icons/x';
	import Zap from '@lucide/svelte/icons/zap';

	const ICONS = {
		'arrow-left': ArrowLeft,
		'arrow-left-right': ArrowLeftRight,
		'arrow-up': ArrowUp,
		award: Award,
		activity: Activity,
		backpack: Backpack,
		list: List,
		'list-checks': ListChecks,
		'notebook-pen': NotebookPen,
		'book-open': BookOpen,
		bot: Bot,
		bug: Bug,
		check: Check,
		'chevron-down': ChevronDown,
		'chevron-right': ChevronRight,
		'chevron-up': ChevronUp,
		circle: Circle,
		'circle-dashed': CircleDashed,
		'circle-dot': CircleDot,
		'circle-minus': CircleMinus,
		'circle-plus': CirclePlus,
		'circle-x': CircleX,
		coins: Coins,
		delete: Delete,
		'corner-down-left': CornerDownLeft,
		'corner-down-right': CornerDownRight,
		download: Download,
		flag: Flag,
		'scroll-text': ScrollText,
		/* a short rest is an hour by the fire, a long one is making camp — the two used to share the
		   moon, which said "rest" for both and told them apart not at all */
		'flame-kindling': FlameKindling,
		folder: Folder,
		'grip-vertical': GripVertical,
		infinity: Infinity_,
		info: Info,
		'sliders-horizontal': SlidersHorizontal,
		minus: Minus,
		footprints: Footprints,
		'key-round': KeyRound,
		moon: Moon,
		'sun-moon': SunMoon,
		'paw-print': PawPrint,
		pencil: Pencil,
		plus: Plus,
		power: Power,
		recycle: Recycle,
		'rotate-ccw': RotateCcw,
		'undo-2': Undo2,
		ellipsis: Ellipsis,
		'rotate-cw': RotateCw,
		save: Save,
		search: Search,
		settings: Settings,
		shield: Shield,
		skull: Skull,
		sparkles: Sparkles,
		star: Star,
		sun: Sun,
		swords: Swords,
		'table-2': Table2,
		target: Target,
		tent: Tent,
		timer: Timer,
		'trash-2': Trash2,
		'triangle-alert': TriangleAlert,
		upload: Upload,
		'user-round': UserRound,
		users: Users,
		'log-in': LogIn,
		x: X,
		zap: Zap,
	};

	export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
	let {
		name,
		size = 15,
		fill = 'none',
		label,
	}: {
		name: IconName;
		/** Px, and it is the FONT's size that it should match, not the box's — 15 sits with body text. */
		size?: number;
		/** `currentColor` fills the shape (a pinned ★ against an unpinned ☆); otherwise line art. */
		fill?: string;
		/** Set ONLY when the icon is the whole of a control's meaning — an icon-only button. Next to a
		 *  text label it must stay unset, or a screen reader reads the label twice. Unset → Lucide marks
		 *  the svg `aria-hidden`, which is the right default for decoration. */
		label?: string;
	} = $props();

	const Glyph = $derived(ICONS[name]);
</script>

<Glyph {size} {fill} {...label ? { 'aria-label': label, role: 'img' } : {}} />
