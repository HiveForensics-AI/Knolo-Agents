# Backup

Backup targets, uploads and restore, and what a restore carries over on top of the restored Knolo. The owner chooses where
the Knolo is backed up (a folder on one of the Knolo's machines, or their Radius account); every session and the server's own
data then upload there as they change, and a new Knolo can be restored from such a backup. This doc says what is backed
up, where, how a restore works and who may manage it.

## What it adds

- **Backup** (kind `knolo.backup.backup`): the one backup thing in Knolo, made by the plugin at Global (the root) and fixed
  there: nobody deletes or moves it. A configuration: it holds whether the Knolo is backed up, where backups go, the
  server data's status and how many sessions are in each state. The data is the plugin's, Knolo-wide, not the thing's.
- **Target types** (`knolo.backup.targets`, a registry): where backups go. `folder`: a full path on one of the Knolo's
  machines, written through that machine; `radius`: the owner's Radius account in one organization.
- **Uploads**: each session's store, on its worker, and the server's own store (the session index and the rest of its
  data, named `server-<device id>` at the target), each uploading what changed since its last upload.
- **The catch-up**: starts the worker of every backed-up session not caught up with the current target, two at a
  time, since a worker uploads only while it runs; a first upload is a full copy.
- **The restore**: makes a new Knolo from a backup: on Home's restore card, or by `knolo-roam restore`.
- **A restore's carry-over** (`knolo.backup.restore-carry-overs`, a registry): what the new Knolo's first start set up (the
  owner's browser sign-ins, the vault, sign-ins and logins, machines) is sealed before the restore and applied on top of
  the restored Knolo after its restart.
- **Server commands** for `knolo-roam restore`: `backup-machines`, `backup-list`, `backup-restore`, the owner's.

## For people

- **The backup's Settings** (Global's Settings, the backup thing; nothing without Manage): **Back up this Knolo** turns
  it off; backups are coming soon, so while off the switch is read only, "Coming soon: backups can't be turned on
  yet." under it (backups already on stay on until turned off; the config files may still turn them on); **Where
  backups go** chooses a folder with the folder picker, **Back up to your Radius account** (refused while the Knolo isn't
  signed in to Radius), or **Clear**; a refusal shows under the row ("The folder ... is not
  there now (a drive or share not connected?)", "Knolo may not write in ...", "A backup may not go inside Knolo's own data
  folder."). Under the backup's name, how this Knolo's own data stands ("Not backed up yet", "Uploading", "Backed up",
  ...). Once a target is chosen, how many sessions are Backed up, Retrying, Paused and Stopped, each count opening its
  sessions with their state, why and since when.
  Another folder or machine is a new backup: every session is uploaded there whole. A field a config file locks is read
  only, with the lock's words.
- **Recovery key**: while backups are on, the owner sees a note to save it, with the secrets plugin's row showing it. A
  backup never holds the vault's key: restoring the logins needs the recovery key.
- **Restore a Knolo** (Home, on a new Knolo only, the owner's): "Restore a Knolo from its backup" with **A folder** (on one of
  the Knolo's machines; **Add a machine** for a folder on a machine not added yet) or **Your Radius account** (once the
  Knolo is signed in to Radius). "Whose backup?": the old Knolo's recovery key (optional: without it, you sign in to each
  login again), then one outlined button per backup, newest first. Each shows the machine above the time of its last
  backup and the session count. **Show** and **Hide** change only the key's visibility. **Back** returns to the source
  picker even if no backups were found. Pressing a backup restores it. Knolo shows how many sessions are in, offers
  **Cancel** while it pulls, and reloads the page once the restored Knolo runs.

## Rules

- **Manage** (people only, Admin's) gives everything: the overview, on and off, the target, the restore and its
  cancel. The owner holds it (their Admin row at Global) until they give someone Admin on it in Share. Agents never
  hold it, and the plugin gives them no tools.
- Backup is whole or nothing: every session and the server's own data, never a part.
- The plugin is always on ("Always on: backups need it"): switched off, nothing would trim its stores' outboxes.
- **Session states**: `synced`; `retrying` (the last upload failed, retried by itself); `paused` (`off`, or `no_target`:
  nothing chosen); `stopped`, needing the owner: `diverged` (another Knolo continued the session first), `behind` (the
  store lost commits already uploaded), `refused` (the target refused an upload for good), `invalid_target` (the
  target can't work until changed), `catch_up_failed` (the session couldn't be caught up for 7 days; opening it tries
  again). A failing catch-up is retried with backoff (30 minutes doubling, at most once a day), and again when the
  server starts, the target changes or the session is opened.
- **Off pauses**: turning backup off only pauses uploads; the outbox keeps the commits, so turning it on again uploads
  only those. After 30 days without uploads (paused or stopped, never while only retrying) the pending commits are
  dropped and resuming uploads a full copy.
- **A target is opened when chosen**: a choice that doesn't open now is refused with why. The same place chosen again
  resumes where its sessions were; another place, also of the same type, starts from a full copy. A folder's path is
  placed when stored (a link to a folder and the folder are one target), never inside Knolo's own data folder, never
  made. Two Knolos never share a backup folder. A Radius choice opens only while the Knolo's Radius sign-in is to that
  organization.
- **Deleting a session** deletes its backup at the target (retried until it succeeds); another Knolo restored from that
  backup keeps the session and uploads it whole again.
- **Only a new Knolo is restored** (no session anywhere, archived ones too): a restore replaces the Knolo whole. Only a
  supervised server restores (`knolo-roam start`; a foreground `knolo-roam server` would only stop at the restart). One
  restore at a time. Nothing runs during it: the Knolo takes no change until its restart or its end. Cancel, a reload of
  the backup plugin or the process ending stop it before it is staged, nothing changed ("this Knolo is still new"); once
  its mark is being written nothing stops it. A restore that failed after marking the restored Knolo and couldn't remove
  the mark is stuck: the Knolo takes no changes, and its next start may become the restored Knolo. Changes made elsewhere
  during a restore, outside the things layer (a preference, a sign-out), are not kept.
- **The recovery key**, typed on the restore card, is checked against the backup before anything is staged: a key that
  opens none of its logins refuses the restore. Without one the old logins are dropped after the restart.
- A restore takes the server data a device left, then every session whose latest upload that device wrote. The
  restored Knolo gets a device id of its own and backs up its server data anew under it.
- No automatic restore point is taken before a plugin update that migrates stored data (planned:
  [KNOLO-1712 Roll back a plugin update that migrated stored data: an automatic restore point before the
  update](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1712)); the backup follows the stores as they change, so it holds
  the migrated data too.

## Configuration

- **`knolo.json`** may set the Knolo's backup switch and target: `kinds["knolo.backup.backup"].value` with `enabled` and
  `target`, the target in its stored form (`{ "type": "folder", "settings": { "machine": …, "path": … } }`, the machine
  by id or by key, `{ "thing": "<kind>:<key>" }`, a seeded one by its kind alone as below; a Radius target names its
  organization, `{ "type": "radius", "settings": { "organization": … } }`), and a lock there (`"lock": true`) fixes
  the fields it names. `enabled: true` waits for a valid target. A malformed machine reference leaves the target out
  with its reason, never the fields beside it. `knolo-roam config` says what each field did.

  ```jsonc
  "kinds": {
    "knolo.backup.backup": {
      "value": {
        "enabled": true,
        "target": {
          "type": "folder",
          "settings": { "machine": { "thing": "knolo.environments.this-device" }, "path": "/mnt/backup/knolo" }
        }
      },
      "lock": true
    }
  }
  ```

- **Effects follow the lock**: uploads and the catch-up run only while backup is on and no lock on it is being applied.
  An upload begins only then, one whose target changed while it waited is refused, and one still streaming stops (its
  next chunk or finish refused, nothing published) once backup turns off, a lock on it is being applied or another
  target is chosen.
- **`knolo-roam restore [--from <folder> | --radius] [--device <id>]`** makes a new Knolo from a backup through the Knolo itself,
  as its page does: it starts the new Knolo (or uses the one running), asks where the backup is unless `--from` (a folder
  on this computer) or `--radius` says it, lists the Knolos there newest first, takes whose (`--device`, else the only one,
  else it asks), restores it and prints the restored owner's link. With `--from` it first refuses a data directory that
  holds anything.

## More

`knolo:target-api` sections "15. Secrets: the vault" (the vault over a restore, a restore's carry-over) and "Device
policy: a seeded kind's values and locks";
`knolo:recipes` sections "I want to give the backup a target" and "Secrets and the backup" (the recovery key, the vault);
`knolo:data` (stored data and migrations). Related: `knolo.secrets` (the vault and the recovery key), `knolo.environments`
(the machines a folder is on), `knolo.radius` (the Radius target), `knolo.sessions`.

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
