/* Official YouTube IFrame player integration for the static ONYX web build. */
(function () {
  'use strict'
  window.__onyxAttachYoutube = function (app) {
    var store = app.store, engine = app.player
    var originalTrack = store.getState().playTrack
    var original = {}
    ;['play', 'pause', 'seek', 'getPosition', 'setVolume', 'onNearEnd'].forEach(function (name) { original[name] = engine[name] })
    var active = false, videoId = '', generation = 0, yt = null, pending = null, apiPromise = null
    var box = document.createElement('section')
    box.className = 'onyx-youtube-player'; box.hidden = true
    box.setAttribute('aria-label', 'YouTube video player')
    box.innerHTML = '<div class="onyx-yt-header"><span>YOUTUBE PLAYER</span><button type="button" aria-label="Close YouTube player">×</button></div><div id="onyx-youtube-frame"></div><div class="onyx-yt-help">If playback does not start, press play in the video. YouTube audio bypasses ONYX effects. <a target="_blank" rel="noopener noreferrer">Open on YouTube</a></div>'
    document.body.appendChild(box)
    var link = box.querySelector('a')
    function hidePlayer() {
      active = false; ++generation
      if (yt && typeof yt.stopVideo === 'function') try { yt.stopVideo() } catch (_) {}
      box.hidden = true; engine.playing = false
    }
    box.querySelector('button').addEventListener('click', function () {
      if (!active) return
      hidePlayer(); store.setState({status:'idle',transport:null,current:null})
    })
    function loadApi() {
      if (window.YT && window.YT.Player) return Promise.resolve(window.YT)
      if (apiPromise) return apiPromise
      apiPromise = new Promise(function (resolve, reject) {
        var done = false, old = window.onYouTubeIframeAPIReady, timer
        function fail() { if (done) return; done = true; clearTimeout(timer); apiPromise = null; reject(new Error('YouTube player could not load. Check your connection or content blocker.')) }
        window.onYouTubeIframeAPIReady = function () { if (typeof old === 'function') try { old() } catch (_) {} ; if (done) return; done = true; clearTimeout(timer); resolve(window.YT) }
        timer = setTimeout(fail, 15000)
        var script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api'; script.onerror = fail; document.head.appendChild(script)
      }); return apiPromise
    }
    function isCurrent() {
      if (!active || !yt) return false
      try { var data = yt.getVideoData(); return !data || !data.video_id || data.video_id === videoId } catch (_) { return true }
    }
    function getYT() {
      if (yt && typeof yt.loadVideoById === 'function') return Promise.resolve(yt)
      if (pending) return pending
      pending = loadApi().then(function (YT) {
        return new Promise(function (resolve, reject) {
          var finished = false
          var timeout = setTimeout(function () { if (!finished) {finished=true; pending=null; reject(new Error('YouTube player did not become ready.'))} },15000)
          try {
            yt = new YT.Player('onyx-youtube-frame', {
              width:'100%', height:'200', playerVars:{playsinline:1,rel:0,origin:location.origin},
              events:{
                onReady:function(e){ if(!finished){finished=true;clearTimeout(timeout);resolve(e.target)} },
                onStateChange:function(e){
                  if(!isCurrent()) return
                  if(e.data===YT.PlayerState.PLAYING){engine.playing=true;store.setState({status:'playing',transport:'youtube'});var dur=Number(yt.getDuration());if(dur>0){var cur=store.getState().current;if(cur&&cur.id===videoId)store.setState({current:Object.assign({},cur,{duration:dur})})}}
                  else if(e.data===YT.PlayerState.PAUSED){engine.playing=false;store.setState({status:'paused'})}
                  else if(e.data===YT.PlayerState.BUFFERING){store.setState({status:'loading'})}
                  else if(e.data===YT.PlayerState.ENDED){engine.playing=false;if(engine.onEnded)engine.onEnded()}
                },
                onError:function(e){if(!isCurrent())return;engine.playing=false;store.setState({status:'error'});store.getState().setError('YouTube cannot play this video here (code '+e.data+'). Use Open on YouTube or try another track.')}
              }
            })
          } catch(e) {clearTimeout(timeout);pending=null;reject(e)}
        })
      }).catch(function(e){ pending=null; throw e });return pending
    }
    store.setState({playTrack:async function(track,queue,index) {
      if(!track) return
      if(track.local || track.source==='audius') { if(active) hidePlayer(); return originalTrack(track,queue,index) }
      var id=String(track.id || '')
      if(!/^[A-Za-z0-9_-]{11}$/.test(id)){store.getState().setError('Invalid YouTube video ID');return}
      var state=store.getState(), ticket=++generation
      app.cancel(); engine.ensure(); engine.stopForSwitch(); active=true; videoId=id; box.hidden=false
      link.href='https://www.youtube.com/watch?v='+encodeURIComponent(id)
      store.setState({status:'loading',transport:'youtube',current:Object.assign({},track,{codec:'YouTube embed',abr:0}),queue:queue||state.queue,index:index==null?state.index:index,error:null})
      try {
        var player=await getYT(); if(!active || ticket!==generation) return
        player.loadVideoById(id); player.setVolume(Math.round((store.getState().volume ?? .85)*100))
      } catch(e) { if(!active || ticket!==generation)return;store.setState({status:'error'});store.getState().setError(e.message || 'YouTube player unavailable') }
    }})
    engine.pause=function(){if(!active)return original.pause.call(engine); if(yt&&yt.pauseVideo)yt.pauseVideo();engine.playing=false}
    engine.play=async function(){if(!active)return original.play.call(engine);if(yt&&yt.playVideo)yt.playVideo()}
    engine.seek=function(t){if(!active)return original.seek.call(engine,t);if(yt&&yt.seekTo&&Number.isFinite(t))yt.seekTo(Math.max(0,t),true)}
    engine.getPosition=function(){if(!active)return original.getPosition.call(engine);try{return {t:Number(yt?.getCurrentTime())||0,d:Number(yt?.getDuration())||Number(store.getState().current?.duration)||0}}catch(_){return {t:0,d:0}}}
    engine.setVolume=function(v){original.setVolume.call(engine,v);if(active&&yt&&yt.setVolume)yt.setVolume(Math.round(Math.max(0,Math.min(1,v))*100))}
    engine.onNearEnd=function(){if(!active&&original.onNearEnd)return original.onNearEnd.apply(engine,arguments)}
  }
})()
