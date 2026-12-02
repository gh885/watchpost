# packages/eventstream

`insert` 不失败也不丢弃，队列满时用背压；consumer 的缺陷只记日志，不能让 drain 停摆。
