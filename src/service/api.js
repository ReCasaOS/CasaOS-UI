import appCategories from './appCategories.js'
import apps from './apps.js'
import backup from './backup.js'
import batch from './batch.js'
import cleanup from './cleanup.js'
import cloud from './cloud.js'
import container from './container.js'
import disks from './disks.js'
import domains from './domains.js'
import driver from './driver.js'
import file from './file.js'
import fleetStatus from './fleetStatus.js'
import folder from './folder.js'
import gitApps from './gitApps.js'
import gpu from './gpu.js'
import hostDevices from './hostDevices.js'
import image from './image.js'
import local_storage from './local_storage.js'
import networkAddress from './networkAddress.js'
import port from './port.js'
import samba from './samba.js'
import storage from './storage.js'
import sync from './sync.js'
import sys from './sys.js'
import updates from './updates.js'
import users from './users.js'
import webFrame from './webFrame.js'

export default {
	// Apps
	appCategories,
	apps,
	backup,
	sync,
	cleanup,
	updates,
	gitApps,
	gpu,
	hostDevices,
	container,
	webFrame,
	// Files
	file,
	folder,
	image,
	batch,
	// Devices
	disks,
	storage,
	samba,
	driver,
	cloud,
	fleet: fleetStatus,
	// System
	sys,
	domains,
	networkAddress,
	port,
	// User
	users,
	local_storage,
}
