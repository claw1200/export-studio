import type { SettingsTab } from '$lib/settings'
import {
  AudioWaveform,
  Blend,
  Database,
  FileJson,
  FileAudio,
  FlaskConical,
  Info,
  Keyboard,
  Monitor,
  Palette,
  SlidersHorizontal,
  Volume2,
  Wrench
} from '@lucide/svelte'
import AboutSettings from './AboutSettings.svelte'
import AnalysisSettings from './AnalysisSettings.svelte'
import AudioSettings from './AudioSettings.svelte'
import ConfigFileSettings from './ConfigFileSettings.svelte'
import ConvertSettings from './ConvertSettings.svelte'
import DatabaseSettings from './DatabaseSettings.svelte'
import DeveloperSettings from './DeveloperSettings.svelte'
import DisplaySettings from './DisplaySettings.svelte'
import type { SettingsPageComponent } from './experiments'
import ExperimentsSettings from './ExperimentsSettings.svelte'
import GeneralSettings from './GeneralSettings.svelte'
import KeyboardSettings from './KeyboardSettings.svelte'
import MixSettings from './MixSettings.svelte'
import ThemeSettings from './ThemeSettings.svelte'

export type SettingsSection = SettingsTab | 'configFile' | 'about'

export type SectionInfo = {
  id: SettingsSection
  label: string
  icon: typeof Keyboard
  page: SettingsPageComponent
}

export const SECTIONS: SectionInfo[] = [
  { id: 'general', label: 'General', icon: SlidersHorizontal, page: GeneralSettings },
  { id: 'audio', label: 'Audio', icon: Volume2, page: AudioSettings },
  { id: 'display', label: 'Display', icon: Monitor, page: DisplaySettings },
  { id: 'theme', label: 'Theme & colors', icon: Palette, page: ThemeSettings },
  { id: 'mix', label: 'Mix', icon: Blend, page: MixSettings },
  { id: 'analysis', label: 'Import & analysis', icon: AudioWaveform, page: AnalysisSettings },
  { id: 'convert', label: 'Convert formats', icon: FileAudio, page: ConvertSettings },
  { id: 'database', label: 'Database & files', icon: Database, page: DatabaseSettings },
  { id: 'keyboard', label: 'Keyboard shortcuts', icon: Keyboard, page: KeyboardSettings },
  { id: 'experiments', label: 'Experiments', icon: FlaskConical, page: ExperimentsSettings },
  { id: 'developer', label: 'Developer options', icon: Wrench, page: DeveloperSettings },
  { id: 'configFile', label: 'Config file', icon: FileJson, page: ConfigFileSettings }
]

export const ABOUT: SectionInfo = { id: 'about', label: 'About', icon: Info, page: AboutSettings }
