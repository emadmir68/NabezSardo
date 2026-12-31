/* Entry point kept for older pages that still load /assets/text-story.js (crawler/legacy HTML).
   Full-text Story pages are now made by the Vision Glass media studio (public/assets/media/).
   In Node it exposes the shared layout helpers for the regression tests. */
(function(){
  if(typeof module!=='undefined'&&module.exports){module.exports=require('./assets/media/nabz-media.js');return;}
  if(typeof document==='undefined'||document.querySelector('script[data-nzm-studio]'))return;
  var s=document.createElement('script');s.src='/assets/media/nabz-media-studio.js';s.defer=true;s.setAttribute('data-nzm-studio','');
  document.head.appendChild(s);
})();
