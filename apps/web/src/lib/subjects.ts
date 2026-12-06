import {
  IconBinaryTree,
  IconBolt,
  IconBrandAngular,
  IconBrandJavascript,
  IconBrandReact,
  IconBrandNodejs,
  IconCoffee,
  IconCpu,
  IconCube,
  IconDatabase,
  IconLeaf,
  IconNetwork,
  IconServer,
  type Icon,
} from '@tabler/icons-react'
import { SUBJECTS as SUBJECT_DEFS, type SubjectId } from '@preParena/shared'

const SUBJECT_ICONS: Record<SubjectId, Icon> = {
  dsa: IconBinaryTree,
  sql: IconDatabase,
  java: IconCoffee,
  oops: IconCube,
  'spring-boot': IconLeaf,
  'system-design': IconServer,
  javascript: IconBrandJavascript,
  react: IconBrandReact,
  angular: IconBrandAngular,
  rxjs: IconBolt,
  nodejs: IconBrandNodejs,
  os: IconCpu,
  networks: IconNetwork,
}

/** Subject list (ids + labels from the shared contract) with their UI icons. */
export const SUBJECTS = SUBJECT_DEFS.map((s) => ({ ...s, Icon: SUBJECT_ICONS[s.id] }))

export function subjectLabel(id: string): string {
  return SUBJECT_DEFS.find((s) => s.id === id)?.label ?? id
}
