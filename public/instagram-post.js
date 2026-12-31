/* Entry point kept for older pages that still load /assets/instagram-post.js (crawler/legacy HTML).
   The Instagram post is now made by the Vision Glass media studio (public/assets/media/). */
(function(){
  if(typeof document==='undefined'||document.querySelector('script[data-nzm-studio]'))return;
  var s=document.createElement('script');s.src='/assets/media/nabz-media-studio.js';s.defer=true;s.setAttribute('data-nzm-studio','');
  document.head.appendChild(s);
})();
