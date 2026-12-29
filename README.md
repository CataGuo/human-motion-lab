# Human Motion Lab

Tried to be *the best human motion simulator under 1 MB at falling over.*

**English** · [简体中文](README.zh-CN.md)　|　**[Launch the simulator ↗](https://cataguo.github.io/human-motion-lab/)**

> **This project is no longer maintained.**
>
> **Human Motion Lab is a simple demo for trying out algorithms for a few types of wearable devices**, such as wrist-worn step counters and waist-worn fall detectors. Simulation results alone cannot establish how reliably a device works in real use.

Compare walking with waving in place, or sitting down with falling. Adjust effort, strength, flexibility and surface grip to see how the body's motion and contact forces change.

[![Fallen on ice with one hand near the head](examples/ice-fall.png)](https://cataguo.github.io/human-motion-lab/)

[![Arms spread during a recovery step on ice](examples/ice-balance.png)](https://cataguo.github.io/human-motion-lab/)

Use a desktop browser with WebGL 2, a keyboard and a mouse. The simulator runs in your browser without installation or sign-in. The interface opens in English by default. Use **EN / 中文** at the top to switch languages during a trial. Your browser remembers your choice when local storage is available. For offline use, save [index.html](index.html) and open it locally.

## Try it in a minute

1. Hold **W**, then tap the **backtick** key to switch between walking and running. Press **1**, **2** or **3** to change effort. Watch how the feet leave the ground and how the blue height trace changes.
2. Press **Space** while moving. Try again from a standstill. Compare the arm swing, lead leg and rise of the center of mass after takeoff. Use **L** for slow motion.
3. Open **Terrain & body** and select **Replay · Brisk walk onto ice**. Release the movement keys. Watch the feet, torso and hands as grip changes. Press **F** or **G** after a fall to try getting up.
4. Press **P** to pause. Use **Export CSV** to save the trial before resetting, changing starting points or applying a new body size. Switching away from the window also pauses the simulation.

## Design philosophy

**An input expresses what the person is trying to do. The simulation works out how far the body can follow through.**

Imagine sprinting forward and suddenly asking the body to move left. The feet may already be unloading, the pelvis still has forward momentum, and braking and turning draw on the same limited grip. Depending on the moment you turn, the body may change direction, take a recovery step or fall.

We call that request a **movement intent**. An intent can come from the operator or from an automatic response to the body's state. Both influence the next movement, and the resulting pose and contacts feed back into the next calculation.

| Stage | What happens during a control cycle |
| --- | --- |
| Read the current state | Use movement direction, body and joint velocities, gait phase and recent support contacts. |
| Form a response | Blend the requested action with balance, bracing and landing responses. Generate targets for the limbs and trunk. |
| Apply physical limits | Scale active joint torques by strength, axis and direction. Flexibility affects range of motion and passive resistance. Some joint limits depend on neighboring joint angles. |
| Solve and observe | Advance the articulated body under gravity, joint constraints, friction and collisions. Read back the resulting pose, contacts, center of mass and fall state. |

The controller updates at **100 Hz**. Each 10 ms cycle normally contains two 5 ms physics steps. The renderer interpolates between poses. You can slow down the display and still examine the same simulation-time intervals in the export.

We encode goals and response rules, leaving the solver to determine the final sequence of poses. A scripted request to take a step can still end in a slip. The current implementation combines rigid-body dynamics with procedural pose targets, tracking forces, balance assistance and explicit transition rules. Gaits and recovery strategies have programmed structure. Desk work uses a randomized task sequence. This is a simplified model of human motion with no individual muscle or nerve simulation.

**The ordinary human preset is the primary reference for fitting and tuning all model parameters.** We use 1× strength and 1× flexibility as the baseline. Tuning relies mainly on simulation trials and visual inspection. The parameters have not been individually calibrated against human measurements. Extreme strength and flexibility settings extrapolate beyond that baseline.

## Why development stopped

**A controller that can recover its balance may still be a poor predictor of how a person will fall.** On the same patch of ice, one person might shorten their stride before stepping onto it. Another might notice the slip only after their foot has slid too far to recover. Both could have the same strength and flexibility. We wanted to model when each response is likely, including when it comes too late.

A keypress tells us where the operator wants to go. It tells us little about what the person saw, what they expected the ground to feel like or which skills they have practiced. Think of a novice and an experienced cyclist trying to steady the same wobbling bicycle. Turning up a single “balance” setting cannot capture what each has learned to do.

Our controller uses hand-written responses and applies tracking forces directly to body segments to follow target poses. Those forces can help the body recover in ways that joint torques and contact forces alone might not allow. Adding another rule can improve one replay while disrupting others.

We stopped here because testing the next claim would require a different kind of evidence. We would need repeated observations of people with different experience facing comparable disturbances, including failed recoveries. We could then compare when they step or brace, how often they fall and what hits the ground first. Video alone rarely tells us what someone noticed or intended. A learned controller might help, but a convincing replay cannot answer those questions on its own.

## Movement intents you can control

| Intent | How to try it | What to observe |
| --- | --- | --- |
| Walk, run, turn or stop | **WASD**, backtick, **1 / 2 / 3** | Stride, cadence, torso lean and arm swing change with gait and effort. Release movement keys to brake. |
| Sidestep or backpedal | **Alt**, then **A / D / S** | Third-person mode keeps facing separate from travel direction. Reach and force capacity vary with direction. |
| Crouch or move low | **Q**, then **WASD** | Lowering the pelvis changes the available support margin. **Q** requests a return to standing. |
| Jump | **Space** | Approach speed and foot loading influence takeoff, knee drive, flight posture and landing. |
| Roll forward | **T** | The body tucks, rolls and tries to regain foot support. Hold W to run out of the roll or release it to brake. |
| Get up | **F** or **G**, **Y**, **K** after falling | Try a hand-assisted rise, a flare-style leg sweep or a kip-up. Grip, support and momentum affect completion. |
| Sit and move the legs | **C / B** | If moving, slow to a stable stop before sitting with hands on the knees. Toggle leg bouncing without leaving the chair. |
| Move the upper body | **H / J** or drag the left arm | Wave, scratch the head or guide the arm manually. These motions are useful for testing false step counts. |
| Work at a desk | **O** | The model switches among typing, mouse movement, two displays and looking down while the legs move. The desk and chair have collision geometry. |

**Effort** (↑ ↓) changes how vigorously the body attempts a movement. **Strength** (← →) changes its force and torque budget. **Flexibility** changes joint mobility and resistance. The panel also controls height, mass, stoop, surface roughness and friction at the shoes, skin and hands. The athlete and superhuman presets are illustrative model settings.

## Automatic responses and reflexes

These are rules and feedback controllers inspired by protective behavior. Their timing and gains are simulation parameters.

| Trigger | Response the model can attempt |
| --- | --- |
| Turn in place or stop walking | Pivot on a heel and the opposite forefoot, close the trailing foot, or settle through a final weight transfer. |
| Sharp direction change or loss of traction | Brake, lean, spread the arms, lower the torso and attempt a corrective step. Recovery can fail. |
| A shoe or shin strikes an obstacle | Bias the affected hip and knee toward lifting or placing the foot according to the swing phase. |
| The body begins to fall with active control | Estimate the fall direction, rotate the trunk and reach forward or backward to brace. The arms reduce sideways tracking effort once the hands take load. |
| Takeoff, descent and renewed foot contact | Shift gaze toward the estimated landing area, prepare the legs and flex on landing. |
| Hands or feet regain support during recovery | Adjust the transfer of weight and the pace of rising as contact load and hand slip change. |

**Disturbances are separate from fall detection.** Press **4** for a fixed barrier, **5** for stairs, **6** for a movable stool or **7** to toggle ground friction. A stationary person can remain upright when an obstacle appears. **8** simulates loss of consciousness. It removes active support and suppresses protective reaching, leaving gravity, passive joint response and contacts to shape the collapse. **F** repeats the selected disturbance while upright. Once down, **F** or **G** requests a hand-assisted rise.

The [fall reference](reference.js) evaluates head and pelvis height, torso tilt and sustained evidence of contact. The exported `fallen` flag can therefore change later than the first impact. It describes a simulated outcome and says nothing about the medical cause.

### Catching a fall and settling after impact

Select **Replay · Break a fall with your hands** and release the movement keys. The trial sets the starting conditions, walking input and timing of a barrier. Watch the hands take load and the elbows and wrists resist collapse. Sufficient upward hand impulse, low slip and lower-limb support allow the controller to try shifting weight back onto the feet. Recovery requires sustained foot contact, upright posture and low pelvis speed.

**Stay conscious after a fall** is on by default. After a confirmed fall, once the impact subsides, the body tries to ease joints into a range of low passive resistance. It can shift weight and withdraw limbs, especially a hand or forearm caught under the head, trunk or pelvis. Limited effort and time mean some positions remain uncomfortable. The model waits for a get-up command such as F or G.

Turning the switch off disables only the post-fall adjustment. Key 8 simulates sudden loss of consciousness and disables both protective responses. These are illustrative control rules, with no clinical assessment of pain or consciousness.

## Example tests for wearable algorithms

A wrist can travel several meters while the feet stay still. That makes waving a useful test for a step counter. A quick sit, a low crouch and a fall can all lower the pelvis, making them useful comparison cases for a fall detector.

| Prototype | Trials to compare | Reference signals available in the lab |
| --- | --- | --- |
| Wrist-worn step counter | Walk and run, then wave, scratch the head, bounce a leg or type | Foot-contact step count, left and right shoe impulses, wrist and forearm angles |
| Waist-worn fall detector | Sit, crouch, jump, recover from a slip, trip or lose support | Pelvis motion, torso tilt, body contacts and the model's fall flag |
| Foot or shoe tracker | Walk forward, sidestep, backpedal, cross uneven ground | Ankle positions, foot support, contact impulses and forefoot bend |
| Hand support monitor | Rise with different palm friction settings | Left and right normal impulses, tangential impulses and contact slip speeds |

### A reproducible wrist-motion example

This experiment measures the **3D path length of the left wrist** over 3.5 seconds after a 0.61-second settling period. The model uses seed 101 and 60% effort. The following values came from running the example in this repository.

| Trial | Wrist path | Steps from foot contact |
| --- | ---: | ---: |
| Stand still | 0.01 m | 0 |
| Wave in place | 2.55 m | 0 |
| Walk forward | 4.35 m | 7 |

After `npm ci`, save the following as `trial.mjs` in the repository root and run `node trial.mjs`.

```js
import { Human } from './physics.js'

for (const task of ['stand', 'wave', 'walk']) {
  const h = new Human(101, { intensity: 60, runMode: false })
  for (let i = 0; i < 61; i++) h.step()
  if (task === 'wave') h.action('wave')

  let travel = 0
  for (let i = 0; i < 350; i++) {
    const before = h.pose.arms[0].wrist.clone()
    h.step(task === 'walk' ? 1 : 0)
    travel += before.distanceTo(h.pose.arms[0].wrist)
  }
  console.log(task, travel.toFixed(2), h.count)
}
```

To test a device algorithm, choose a mounting point and orientation on a body segment. Feed your algorithm only the signals available at that location. Keep the model's step count and fall state separate for scoring. Compare missed steps, false alarms and detection delays across speeds, body sizes and surfaces.

**Scope of the public build.** It provides motion and contact data. The example reads wrist position directly from the simulation. The CSV contains selected joint angles and positions. To emulate an inertial measurement unit (IMU), add a sensor model for the mounting transform, gravity, sampling rate, range, noise and bias. The public build includes no watch firmware, physiological signals or calibrated sensor output. Validate device performance with real hardware and representative human data before drawing safety or clinical conclusions.

## Experiments and data

- **Running roll.** Select Straightaway for enough room to accelerate. Hold W and press T. The recovery controller follows measured center-of-mass motion and blends back into the gait as the feet take load. Change the timing or release W to compare outcomes. The ground can dissipate momentum, and a roll may fail. Run `node tests/roll.js` for fixed trials.
- **Ice entry.** The replay resets the model to 180 cm, 72 kg, 80% walking effort, 1× strength, flexibility and palm friction, with seed 101. Ordinary resets can change the seed.
- **Palm friction.** Set **Palm friction** to 1×, press **8**, wait for the body to settle and press **G**. Repeat with 0×. The readout measures loaded palm slip. Only the heel and front pads facing the surface use palm friction. Fingers, edges and the back of the hand use body friction. Finger load is limited. During a conscious fall the arms reach out, the wrists extend and the elbows yield under load. Forearm contact can transfer support through the upper arms while the neck tries to keep the head clear. A late or sliding brace can still result in head impact. CSV hand columns include all hand contacts.
- **Explore the field.** Choose a starting point for the 200 m track, twin hills, furnished two-story building, obstacle course, jumping platforms, spiral slide, ice, high-grip lane or uneven terrain. Select the track and press **Z** for automatic laps.

<details>
<summary>How to read the plots and the 62-column CSV</summary>

The plots show the last six simulated seconds and rescale independently. CSV rows are 10 ms apart. The browser retains up to 60,000 rows and discards the oldest 5,000 at a time when full.

| Fields | Meaning |
| --- | --- |
| `pelvis_speed_m_s`, `path_m` | Horizontal pelvis speed and cumulative horizontal path length. Shifting weight can add distance without a step. |
| `com_y_m`, `jump_rise_m` | Mass-weighted height above the field datum and rise since takeoff. |
| `steps`, `left_contact_Ns`, `right_contact_Ns` | Step events use contact, time off the ground, speed and timing filters. Each shoe's normal impulse is reported in N·s. |
| `tilt_deg`, `fallen`, `reflex_yaw_rad` | Measured trunk tilt, fall reference and protective turn target. A target and an observed angle can differ. |
| `palm_factor`, `left_hand_slip_m_s`, `right_hand_slip_m_s` | Palm friction multiplier and normal-impulse-weighted slip speeds. Each hand also has normal and shear impulse columns. |

The palm slider ranges from 0× to 2×. At 1×, the nominal coefficient is 0.81 on the field and 0.045 on ice. Each contact's normal impulse limits the combined tangential impulse. As sliding speed increases, the coefficient approaches 76% of its low-speed value. A palm with at least 0.1 N·s of normal impulse in a cycle gets a readout. Below 0.04 m/s it is labeled stable. Slip is blank in the CSV at or below 0.001 N·s.

</details>

## Camera and session controls

| Keys | Action |
| --- | --- |
| **V / M / L** | Follow, overhead view, slow motion |
| **Alt / Ctrl** | Toggle third-person mouse capture / hold to look around independently |
| Drag the scene / scroll | Orbit / zoom |
| **Z** | Start or stop automatic movement |
| **U / P / R** | Toggle robe / pause or resume / reset |

## Build and test

Run these commands from the project root with Node.js and npm.

```sh
npm ci
npm run build
npm test
npm run test:ui
```

The build bundles [app.js](app.js) into [template.html](template.html). Commit the rebuilt `index.html` when changing the simulator. The physics tests cover locomotion, contact, falls and recovery. The browser test uses installed Microsoft Edge by default. Set `BROWSER_CHANNEL=chrome` to use Chrome. It advances time manually and saves screenshots and CSV samples to `artifacts/`. Its frame rate is unsuitable for benchmarking.

| Source | Responsibility |
| --- | --- |
| [physics.js](physics.js) · [drive.js](drive.js) · [step-control.js](step-control.js) | State updates, movement commands, gait and gaze |
| [rig.js](rig.js) · [joint-model.js](joint-model.js) · [muscles.js](muscles.js) · [hand.js](hand.js) · [palm.js](palm.js) | Rigid bodies, joint coupling, torque limits and hand contact |
| [reference.js](reference.js) · [rise.js](rise.js) · [roll.js](roll.js) · [roll-motion.js](roll-motion.js) | Fall reference, recovery and rolling |
| [campus.js](campus.js) · [stadium.js](stadium.js) · [court.js](court.js) · [office.js](office.js) | Terrain, avatar, furniture and desk tasks |
| [app.js](app.js) · [controls.js](controls.js) · [camera.js](camera.js) | Input, views, plots and CSV export |

Three.js handles rendering and cannon-es solves rigid-body dynamics. The standalone HTML includes both license notices.
