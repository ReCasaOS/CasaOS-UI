<template>
	<div class="modal-card import-panel">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="import" /></span>
			<div class="_text">
				<h3 class="title is-header">
					{{ $t('Import') }}
				</h3>
			</div>
			<!-- what is pasted: a compose file, or a docker run command -->
			<b-field class="mb-0">
				<b-radio-button v-model="activeTab" :native-value="0" size="is-small">
					Docker Compose
				</b-radio-button>
				<b-radio-button v-model="activeTab" :native-value="1" size="is-small">
					Docker CLI
				</b-radio-button>
			</b-field>
		</header>

		<section class="modal-card-body">
			<template v-if="activeTab === 0">
				<section class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">{{ $t('Compose file') }}</p>
					</div>
					<div class="_body pt-2">
						<b-field :message="errors" :type="{ 'is-danger': !!errors }" class="mb-0">
							<b-input v-model="dockerComposeCommands" :placeholder="$t('Notice: If there are multiple services, only the first set can be analyzed correctly')" class="import-area" type="textarea" />
						</b-field>

						<b-upload ref="importUpload" v-model="dropFiles" accept=".yaml,.yml" drag-drop expanded @update:model-value="onSelect">
							<section class="section">
								<div class="content has-text-centered">
									<p>
										<b-icon :icon="uploadIcon" custom-size="is-size-2" size="is-40" />
									</p>
									<p class="has-text-full-03">
										{{ dropText }}
									</p>
								</div>
							</section>
						</b-upload>
					</div>
				</section>

				<!-- the app's .env, installed with it: what an env_file: .env and the ${KEY} of the compose read -->
				<section class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">
							.env <span class="has-text-weight-normal has-text-full-04">({{ $t('optional') }})</span>
						</p>
					</div>
					<div class="_body pt-2">
						<b-input v-model="envText" :placeholder="$t('KEY=value, one per line: installed with the app as its .env')" class="import-env" type="textarea" />
						<b-upload v-model="envFile" class="env-drop" drag-drop expanded @update:model-value="onSelectEnv">
							<p class="has-text-centered has-text-full-03 is-size-7 py-2">
								{{ $t('Drop the .env file here or click to upload') }}
							</p>
						</b-upload>
					</div>
				</section>

				<section v-if="needsName" class="settings-card has-anatomy">
					<div class="_body pt-3">
						<b-field :label="$t('App name')" :message="$t('The compose file has no name: installing it as written needs one (lowercase letters, digits, - and _).')" class="mb-0 app-name">
							<b-input v-model="appName" placeholder="byepixel" />
						</b-field>
					</div>
				</section>
			</template>

			<section v-else class="settings-card has-anatomy">
				<div class="_body pt-3">
					<b-field :message="errors" :type="{ 'is-danger': !!errors }" class="mb-0">
						<b-input v-model="dockerCliCommands" class="import-area-cli" type="textarea" />
					</b-field>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1 has-text-full-04 is-size-7 pr-3 _note">
				<template v-if="activeTab === 0">
					{{ $t('Install as written skips the form, which rewrites the ports, the commands and the limits of every service.') }}
				</template>
			</div>
			<div class="is-flex-shrink-0">
				<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
				<b-button v-if="activeTab === 0" :disabled="!canInstallAsWritten" :label="$t('Install as written')" rounded @click="emitInstall" />
				<b-button :label="$t('Submit')" rounded type="is-primary" @click="emitSubmit" />
			</div>
		</footer>
	</div>
</template>

<script>
import composerize from 'composerize'
import { parse, stringify } from 'yaml'
import { guessedIcon, iconFallback } from '@/components/Apps/appIcon'
import { APP_NAME, asWritten, composeInfo, withInstallEnv } from './installEnv'

export default {
	props: {
		netWorks: Array,
		oriNetWorks: Array,
		deviceMemory: Number,
	},
	// update: the compose for the form, and the .env to install with it; install: the text to install as written
	emits: ['update', 'install', 'close'],
	data() {
		return {
			activeTab: 0,
			file: {},
			dropFiles: {},
			dockerCliCommands: '',
			dockerComposeCommands: '',
			appFileLoaded: false,
			errors: '',
			dropText: this.$t('Drop your Docker Compose file here or click to upload'),
			uploadIcon: 'upload',
			envText: '',
			envFile: {},
			appName: '',
		}
	},
	computed: {
		// a compose without a name: installing it as written needs one
		needsName() {
			try {
				return this.dockerComposeCommands.trim() !== '' && !composeInfo(this.dockerComposeCommands).name
			} catch {
				return false
			}
		},
		canInstallAsWritten() {
			return this.dockerComposeCommands.trim() !== '' && (!this.needsName || APP_NAME.test(this.appName))
		},
	},
	methods: {
		// the compose goes to AppManagement as it is, with its .env: nothing of it goes through the form
		emitInstall() {
			let text
			try {
				text = asWritten(this.dockerComposeCommands, this.appName)
			} catch (e) {
				this.errors = e.message
				return
			}
			this.errors = ''
			this.$emit('install', withInstallEnv(text, this.envText))
			this.$emit('close')
		},
		onSelectEnv(file) {
			const reader = new FileReader()
			reader.onload = () => {
				this.envText = reader.result
			}
			reader.readAsText(file)
		},
		/**
		 * @description: Emit Event to tell parent Update
		 * @return {*} void
		 */
		async emitSubmit() {
			switch (this.activeTab) {
				case 0: {
					// the .env read with its compose: a paste while the icon is checked must not mix them
					const env = this.envText
					const compose = await this.addTitleToYaml(this.dockerComposeCommands)
					this.dockerComposeCommands = compose
					this.errors = ''
					this.$emit('update', compose, env)
					this.$emit('close')
					break
				}
				case 1: {
					const cleanedCommand = this.dockerCliCommands.replace(/`#.*?`/g, '').replace(/#.*$/gm, '').trim()
					this.dockerComposeCommands = composerize(cleanedCommand)
					this.dockerComposeCommands = await this.addTitleToYaml(this.dockerComposeCommands)
					this.$emit('update', this.dockerComposeCommands)
					this.$emit('close')
					break
				}
				case 2:
					if (this.appFileLoaded) {
						this.errors = ''
						this.$emit('close')
					} else {
						this.errors = this.$t('Please import a valid App file')
						this.parseError = true
					}
					break
			}
		},

		async addTitleToYaml(yaml) {
			const yamlObj = parse(yaml)
			if (yamlObj['x-casaos'] !== undefined)
				return yaml

			const serviceName = Object.keys(yamlObj.services)[0]
			if (serviceName === undefined)
				return stringify(yamlObj)
			yamlObj['x-casaos'] = {}
			yamlObj['x-casaos'].title = {}
			yamlObj['x-casaos'].title.en_us = serviceName
			const icon = guessedIcon(serviceName)
			yamlObj['x-casaos'].icon = (await iconFallback(icon)) || icon
			return stringify(yamlObj)
		},

		volumeAutoCheck(containerPath, hostPath, appName) {
			let finalHostPath = hostPath
			const rootDir = '/DATA'
			const checkArray = [
				{
					keywords: ['config'],
					value: `/AppData/${appName}${containerPath}`,
				},
				{
					keywords: ['tvshows', 'TV', 'tv'],
					value: `/Media/TV Shows`,
				},
				{
					keywords: ['movies', 'Movie', 'movie'],
					value: `/Media/Movies`,
				},
				{
					keywords: ['Music', 'music'],
					value: `/Media/Music`,
				},
				{
					keywords: ['download'],
					value: `/Downloads`,
				},
				{
					keywords: ['pictures', 'photo'],
					value: `/Gallery`,
				},
				{
					keywords: ['media'],
					value: `/Media`,
				},
			]
			checkArray.forEach((item) => {
				if (item.keywords.some((keywordsItem) => {
					return containerPath.includes(keywordsItem)
				})) {
					finalHostPath = rootDir + item.value
				}
			})
			return finalHostPath
		},

		/**
		 * @description: Make String to Array
		 * @param {*} foo
		 * @return {Array}
		 */
		makeArray(foo) {
			const newArray = (typeof (foo) == 'string') ? [foo] : foo
			return (newArray === undefined) ? [] : newArray
		},

		checkYAML() {
			const yaml = parse(this.dockerComposeCommands)
			if (!(yaml?.name in yaml.services)) {
				this.errors = this.$t('Please select a service name in the "services" and add it as the value of the top-level attribute "name" to serve as the main application.')
				return false
			}
			return true
		},
		onSelect(val) {
			const _this = this
			const reader = new FileReader()
			if (typeof FileReader === 'undefined') {
				this.$buefy.toast.open({
					duration: 3000,
					message: this.$t('Your browser does not support file reading.'),
					type: 'is-danger',
				})
				return
			}
			reader.readAsText(val)
			reader.onload = function () {
				_this.dockerComposeCommands = this.result
			}
		},
		clearInput() {
			this.uploadIcon = 'upload'
			this.dropText = this.$t('Drop your Docker Compose file here or click to upload')
			this.appFileLoaded = false
			this.$refs.importUpload.clearInput()
			this.$buefy.toast.open({
				duration: 3000,
				message: this.$t('This is not a valid json file.'),
				type: 'is-danger',
			})
			this.appFileLoaded = false
		},

		getNetworkModel(netName) {
			const network = this.oriNetWorks.filter((net) => {
				return net.name === netName
			})
			return (network.length > 0) ? network[0].name : this.oriNetWorks[0].name
		},
	},
}
</script>

<style lang="scss" scoped>
.import-area {
  ::v-deep .textarea {
    height: 18rem;
    font-family: monospace;
  }
}

.import-area-cli {
  ::v-deep .textarea {
    height: 24rem;
    font-family: monospace;
  }
}

// the drop zones only: the choice of the head is a control too
.upload.control {
  min-height: 7.25rem;

  .section {
    padding: 0.84375rem;
  }
}

// the .env is a few lines: its drop zone is a strip, not a second compose area; the name is one line
.upload.control.env-drop,
.app-name .control {
  min-height: 0;
}

.import-env {
  ::v-deep .textarea {
    height: 6rem;
    font-family: monospace;
  }
}

// on a phone the note takes its own line above the buttons
._note {
  flex-basis: 12rem;
}
</style>
