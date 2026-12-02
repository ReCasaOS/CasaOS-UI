/*
 * @Author: JerryK
 * @Date: 2021-09-18 21:32:13
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-08-11 17:16:42
 * @Description: Disk API
 * @FilePath: \CasaOS-UI\src\service\disks.js
 */
import { api } from './service.js'

const PREFIX = '/disks'
const disks = {

	// The free and used bytes of the file system a path is on (LocalStorage): { path, free, used }.
	size(path) {
		return api.get(`${PREFIX}/size`, { path })
	},

	// get disk list
	getDiskList(data) {
		return api.get(`${PREFIX}`, data)
	},

	umount(data) {
		return api.delete(`${PREFIX}`, data)
	},

	// Get usbs
	getUsbs() {
		return api.get(`${PREFIX}/usb`)
	},

	// Umount usb
	umountUsb(data) {
		return api.delete(`${PREFIX}/usb`, data)
	},

	// the software RAID arrays and their state (LocalStorage reads them from sysfs)
	raid() {
		return api.get(`${PREFIX}/raid`)
	},

	// erases the blank disks (their paths), makes one array of them at level (raid1, raid5, raid6, raid10), formats it
	// and mounts it as the storage name; confirm is that name typed again. Formatting can be long, hence the 10 minutes.
	// engine 'btrfs' makes a Btrfs mirror (level raid1) instead of an mdadm array; without it the body is the one of before
	createRaid(name, level, disks, confirm, acceptDataLoss = false, engine = '') {
		const body = { name, level, disks, confirm, accept_data_loss: acceptDataLoss }
		return api.post(`${PREFIX}/raid`, engine ? { ...body, engine } : body, { timeout: 600000 })
	},

	// starts (or stops) a check of the array name: a scrub of a Btrfs mirror, a check of an mdadm array
	raidCheck(name) {
		return api.post(`${PREFIX}/raid/${encodeURIComponent(name)}/check`)
	},
	raidStopCheck(name) {
		return api.delete(`${PREFIX}/raid/${encodeURIComponent(name)}/check`)
	},

	// gives a Btrfs mirror whose disks are all back its second copies again (a scrub, then a balance, in the background)
	raidResync(name) {
		return api.post(`${PREFIX}/raid/${encodeURIComponent(name)}/resync`)
	},

	// the hour (0 to 23) of a Btrfs mirror's monthly scrub
	raidSchedule(name, hour) {
		return api.put(`${PREFIX}/raid/${encodeURIComponent(name)}/schedule`, { hour })
	},

	// erases the blank disk at path and adds it to the array name; confirm is its name typed again
	addToRaid(name, path, confirm) {
		return api.post(`${PREFIX}/raid/${encodeURIComponent(name)}/disks`, { path, confirm })
	},

	// erases the blank disk at path and changes the RAID 1 name to a RAID 5 of three disks with it; confirm is the disk's name typed again.
	// The call ends when the reshape has started; it goes on in the background
	raidToRaid5(name, path, confirm) {
		return api.post(`${PREFIX}/raid/${encodeURIComponent(name)}/level`, { level: 'raid5', path, confirm }, { timeout: 600000 })
	},

	// makes the filesystem on the array name take all the room the array has (after a reshape); it can take minutes
	growRaidFilesystem(name) {
		return api.post(`${PREFIX}/raid/${encodeURIComponent(name)}/filesystem`, {}, { timeout: 600000 })
	},

	// the logical volumes (LVM) and the room their volume groups have left; { available: false } on a box without LVM
	lvm() {
		return api.get(`${PREFIX}/lvm`)
	},

	// gives the logical volume at path all the room its group has left and grows its filesystem; it can take minutes
	extendLvm(path) {
		return api.post(`${PREFIX}/lvm/extend`, { path }, { timeout: 600000 })
	},

	// SnapRAID: how the protection of the merged storage stands (set up or not, the action at work, how each ended)
	snapraid() {
		return api.get(`${PREFIX}/snapraid`)
	},

	// protects the pool (its mount point) with the storages at parity (one or two mount points)
	setSnapraid(pool, parity) {
		return api.put(`${PREFIX}/snapraid`, { pool, parity })
	},

	// the same with the storages at data (their mount points) in place of a pool, for disks that are not merged yet; nothing is written to the disks
	protectDisks(data, parity) {
		return api.put(`${PREFIX}/snapraid`, { data, parity })
	},

	// forgets the protection; the parity files stay where they are
	removeSnapraid() {
		return api.delete(`${PREFIX}/snapraid`)
	},

	// starts diff, sync, scrub or fix in the background (202); options: { force } for sync, { full } for scrub, { disk, confirm } for fix
	runSnapraid(action, options = {}) {
		return api.post(`${PREFIX}/snapraid/${action}`, options)
	},

	// the sleep of idle hard disks: what was set, each hard disk with its time and how it is now
	spindown() {
		return api.get(`${PREFIX}/spindown`)
	},

	// keeps it: { enabled, minutes, disks: { <by-id name>: minutes, 0 for never } }; turning it on may install hdparm, which takes a while
	setSpindown(config) {
		return api.put(`${PREFIX}/spindown`, config, { timeout: 300000 })
	},

	// interrupts the action at work; SnapRAID saves where it was
	stopSnapraid() {
		return api.delete(`${PREFIX}/snapraid/job`)
	},

	// takes the failed member (sdc1) out of the array name
	removeFromRaid(name, member) {
		return api.delete(`${PREFIX}/raid/${encodeURIComponent(name)}/disks/${encodeURIComponent(member)}`)
	},

	// unmounts the array name, stops it and erases the RAID header of its disks, which read blank after; confirm is the name typed again
	deleteRaid(name, confirm) {
		return api.delete(`${PREFIX}/raid/${encodeURIComponent(name)}`, { confirm })
	},

	// ZFS, read only (LocalStorage): the pools and datasets, or { available: false } on a box without ZFS
	zfs() {
		return api.get(`${PREFIX}/zfs`)
	},

	// the snapshots of one dataset, newest first
	zfsSnapshots(dataset) {
		return api.get(`${PREFIX}/zfs/snapshots`, { dataset })
	},

	// the I/O counters of each pool since it was imported; the rate is the difference between two readings
	zfsIo() {
		return api.get(`${PREFIX}/zfs/io`)
	},

	// the mounts df cannot read: [{mount_point, error}]
	unreadable() {
		return api.get(`${PREFIX}/unreadable`)
	},
}
export default disks
