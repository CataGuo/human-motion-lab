// Keep localization in the presentation layer. Physics and CSV keys stay unchanged.
const storageKey = 'human-motion-lab.language'
let language = 'en'
try {
  if (localStorage.getItem(storageKey) === 'zh-CN') language = 'zh-CN'
} catch {
  // Storage is optional, including for file URLs and private browsing.
}

export const pick = (english, chinese) => (language === 'en' ? english : chinese)
const listeners = new Set()
export function onLanguageChange(refresh) {
  listeners.add(refresh)
}

export function initLanguage() {
  // Cache the English source once so switching never replaces controls or their handlers.
  const bindings = []
  for (const [key, attr] of [
    ['data-zh', null],
    ['data-zh-title', 'title'],
    ['data-zh-aria', 'aria-label'],
  ]) {
    for (const el of document.querySelectorAll('[' + key + ']')) {
      const en = attr ? el.getAttribute(attr) : el.textContent
      const zh = el.getAttribute(key)
      bindings.push(() => {
        if (attr) el.setAttribute(attr, pick(en, zh))
        else el.textContent = pick(en, zh)
      })
    }
  }
  const buttons = document.querySelectorAll('#language button')
  function apply() {
    document.documentElement.lang = language
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.lang === language))
    for (const refresh of bindings) refresh()
    for (const refresh of listeners) refresh()
  }
  for (const b of buttons)
    b.onclick = (event) => {
      // Keep Space available for jumping after a pointer click.
      if (event.detail) b.blur()
      if (language === b.dataset.lang) return
      language = b.dataset.lang
      try {
        localStorage.setItem(storageKey, language)
      } catch {
        /* Keep the choice for this page. */
      }
      apply()
    }
  apply()
}

// Repaint existing canvas textures when the language changes.
export function localizeTexture(texture, draw) {
  onLanguageChange(() => {
    const canvas = texture.image
    canvas.width = canvas.width
    draw(canvas.getContext('2d'))
    texture.needsUpdate = true
  })
  return texture
}

const english = {
  '请用开启图形加速的 Edge / Chrome 打开': 'Enable graphics acceleration in Edge or Chrome and reload.',
  '浏览器未允许捕获，请点击锁定或拖动场地': 'Mouse capture blocked. Click Third person or drag the scene.',
  可按住场地拖动视角: 'Drag the scene to orbit the camera.',
  '第三人称 Alt': 'Third person Alt',
  '退出第三人称 Alt': 'Exit view Alt',
  暂停: 'Pause',
  继续: 'Resume',
  重复: 'Repeat',
  爬起: 'Get up',
  起身中: 'Getting up',
  'WASD 移动　·　Ctrl 环顾　·　Alt 退出第三人称　·　反引号切走跑':
    'WASD move · Ctrl look around · Alt exit · Backtick switches gait',
  'WASD 移动　·　拖动左臂或场地　·　Alt 第三人称　·　滚轮缩放':
    'WASD move · Drag to orbit · Alt third person · Scroll to zoom',
  '快走入冰 · 1× 肌力与柔韧性 · 慢放': 'Ice trial · Brisk walk · 1× strength and flexibility · Slow motion',
  '直线起点 · 前方约 89 米 · 按 W 加速': 'Straightaway · 89 m ahead · Hold W to accelerate',
  前滚: 'Forward roll',
  器械碰撞: 'Equipment impact',
  蹲姿失衡: 'Crouch instability',
  变向失衡: 'Lost balance turning',
  障碍碰撞: 'Barrier impact',
  台阶碰撞: 'Tripped on stairs',
  板凳碰撞: 'Stool impact',
  零摩擦失衡: 'Frictionless slip',
  冰面失衡: 'Slipped on ice',
  抓地突变: 'Grip change',
  地形失衡: 'Uneven footing',
  支撑不足: 'Insufficient support',
  失去意识: 'Loss of consciousness',
  螺旋滑梯: 'Spiral slide',
  鲤鱼打挺: 'Kip-up',
  托马斯起身: 'Flare rise',
  滚出衔接: 'Rolling to stand',
  撑地起身: 'Pushing up',
  前滚蓄力: 'Preparing to roll',
  办公: 'Desk work',
  入座: 'Sitting down',
  横屏阅读: 'Main display',
  敲键盘: 'Typing',
  移动鼠标: 'Using mouse',
  竖屏阅读: 'Portrait display',
  低头查看: 'Looking down',
  跳跃: 'Jumping',
  摆臂: 'Arm swing',
  坐姿抖腿: 'Seated leg bounce',
  坐姿: 'Seated',
  蹲行: 'Crouch walk',
  下蹲: 'Crouch',
  站立: 'Standing',
  冲刺: 'Sprint',
  快跑: 'Run',
  慢跑: 'Jog',
  竞走: 'Race walk',
  快走: 'Brisk walk',
  散步: 'Stroll',
  蹒跚: 'Shuffling',
  走路: 'Walk',
  跑步: 'Run',
  慢走: 'Slow walk',
  自动前进: 'Auto move',
  停止: 'Stop',
  坐下: 'Sit',
  起身: 'Stand up',
  招手: 'Waving',
  挠头: 'Scratching head',
  等待离地: 'Preparing for takeoff',
  减速后起身: 'Waiting to slow',
  直立: 'Upright',
  已倒地: 'Fallen',
  低姿态待确认: 'Checking low pose',
  坐姿或屈身: 'Seated or bent',
  倾斜: 'Leaning',
  未倒地: 'Upright',
  地面零摩擦: 'Ground friction off',
  '开合晃腿 2 Hz · O 离座': 'Leg motion 2 Hz · O to leave',
  冰滑梯: 'Ice slide',
  零摩擦: 'No grip',
  左脚: 'Left',
  右脚: 'Right',
  无足底支撑: 'Neither foot',
  冰面: 'Ice',
  高摩擦: 'High grip',
  起伏路: 'Uneven',
  运动场: 'Field',
  地面摩擦关闭: 'Ground friction off',
  地面摩擦恢复: 'Ground friction restored',
  此处已有障碍物: 'An obstacle is already here',
  前方新增台阶: 'Stairs added ahead',
  前方新增可动板凳: 'Movable stool added ahead',
  前方新增固定障碍: 'Fixed barrier added ahead',
  足部滑移: 'Feet slipping',
  重心偏移: 'Weight shift',
  '张臂 · 压低重心': 'Arms out · Lowering center of mass',
  侧跨收腿: 'Lateral recovery step',
  跨步回收: 'Recovery step',
  恢复平衡: 'Balance restored',
  '失衡 · 反射延迟中': 'Off balance · Reflex pending',
  主动支撑已解除: 'Active support released',
  '支撑不足 · G 重试': 'Insufficient support · G to retry',
  已起身: 'Back on feet',
  '向外滑开 · 尝试撑地': 'Feet sliding apart · Bracing',
  '脚向前滑 · 尝试后撑': 'Feet sliding forward · Reaching back',
  手撑自救成功: 'Balance recovered with hand support',
  '手撑换重 · 尝试站稳': 'Shifting weight from hands to feet',
  '前臂承重 · 上臂支撑': 'Forearm contact · upper-arm support',
  '屈肘承重 · 支撑躯干': 'Bracing through the arms',
  减轻肢体受压: 'Relieving pressure',
  放松关节: 'Easing joint strain',
  '倒地休息 · 等待起身': 'Resting · Waiting to get up',
  '横挡绊倒 · 尝试手撑自救': 'Barrier trial · Hand support',
  手部已触地: 'Hand contact',
  滑行后落地: 'Down after sliding',
  尝试抬脚: 'Trying to lift the foot',
  尝试落脚: 'Trying to plant the foot',
  保护性屈曲与撑地: 'Flexing and bracing',
  重力与接触响应: 'Gravity and contact',
  '仰卧 · 卷髋蓄力': 'Lying back · Tucking hips',
  '屈膝承重 · 伸髋': 'Loading knees · Extending hips',
  '蹬腿推地 · 收足': 'Pushing off · Tucking feet',
  '换手支撑 · 分腿环扫': 'Switching hands · Leg sweep',
  '重心移入支撑足 · 伸髋': 'Loading foot · Extending hips',
  '交替收膝 · 换重': 'Tucking knees · Shifting weight',
  '侧转 · 掌撑': 'Turning · Bracing on hands',
  '双脚承重 · 伸膝站起': 'Feet loaded · Standing up',
  '重心前移 · 等待足底承重': 'Leaning forward · Seeking foot support',
  '顺势收腿 · 手臂前送': 'Tucking legs · Reaching forward',
  '翻滚未完成 · G 起身': 'Incomplete roll · G to get up',
  '烈度 ↑↓': 'Effort ↑↓',
  '肌力 ←→': 'Strength ←→',
  柔韧性: 'Flexibility',
  起伏上限: 'Max rise',
  起伏地摩擦: 'Terrain grip',
  鞋底摩擦: 'Shoe friction',
  体表摩擦: 'Skin friction',
  手掌摩擦: 'Palm friction',
  身高: 'Height',
  体重: 'Mass',
  佝偻程度: 'Stoop level',
  接触与地形: 'Contact and terrain',
  人体参数: 'Body settings',
  轻松: 'Easy',
  常速: 'Normal',
  竞赛: 'Race',
  超人: 'Super',
  虚弱: 'Weak',
  常人: 'Normal',
  运动员: 'Athlete',
  双倍: 'Double',
  三倍: 'Triple',
  僵硬: 'Stiff',
  灵活: 'Agile',
  小跑: 'Trot',
  疾跑: 'Fast',
  超人试验: 'Extreme',
  低支撑能力: 'Low support',
  '72 kg 为参考': '72 kg baseline',
}
export function t(label) {
  if (!label || language !== 'en') return label
  return english[label] ?? label
}
