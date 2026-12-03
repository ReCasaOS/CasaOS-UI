/*
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-03-02 22:48:28
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-06-02 19:54:35
 * @FilePath: \CasaOS-UI\src\store\index.js
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
 */
import { createStore } from 'vuex'
import actions from './actions'
import getters from './getters'
import mutations from './mutations'
import state from './state'

export default createStore({
	state,
	getters,
	mutations,
	actions,
})
