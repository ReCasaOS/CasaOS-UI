import appCategories from './appCategories.js'
import apps from './apps.js'
import backup from './backup.js'
import sync from './sync.js'
import cleanup from './cleanup.js'
import updates from './updates.js'
import gitApps from './gitApps.js'
import gpu from './gpu.js'
import batch from './batch.js'
import container from './container.js'
import disks from './disks.js'
import file from './file.js'
import folder from './folder.js'
import image from './image.js'
import port from './port.js'
import sys from './sys.js'
import storage from './storage.js'
import samba from './samba.js'
import users from './users.js'
import local_storage from './local_storage.js'
import driver from './driver.js'
import cloud from './cloud.js'
import fleetStatus from './fleetStatus.js'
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
	port,
	// User
	users,
	local_storage,
}
