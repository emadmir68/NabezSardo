'use strict';
const publicViews=require('./view-public');
const adminViews=require('./view-admin');
const rebirthPublic=require('./rebirth-public');
const rebirthAdmin=require('./rebirth-admin');
const editorialPublic=require('./editorial-public');
const editorialAdmin=require('./editorial-admin');
const {shortArticleCode}=require('./view-common');

// Keep the Cloudflare Worker and its existing route contract intact while
// replacing the public newsroom and editorial studio presentation.
function rebirthArchive(db,query={}) {
  return editorialPublic.archive(db,query);
}

module.exports={
  ...publicViews,
  ...adminViews,
  ...rebirthPublic,
  ...rebirthAdmin,
  ...editorialPublic,
  ...editorialAdmin,
  home:editorialPublic.home,
  archive:rebirthArchive,
  // These legacy editorial workflows remain connected to the existing app.
  editorialPolicy:editorialPublic.editorialPolicy,
  followup:editorialPublic.followup,
  regions:editorialPublic.regions,
  desks:editorialPublic.desks,
  saved:editorialPublic.saved,
  followupEditor:adminViews.followupEditor,
  shareKit:adminViews.shareKit,
  shortArticleCode
};
