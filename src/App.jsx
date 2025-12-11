import { useState, useEffect } from 'react'
import './App.css'

function App() {
  const [activeFilter, setActiveFilter] = useState('전체')
  const [cardImages, setCardImages] = useState({})
  const [loading, setLoading] = useState(true)
  const [recommendations, setRecommendations] = useState([])
  const [completionData, setCompletionData] = useState(null)
  const [detectedArchetype, setDetectedArchetype] = useState(null)
  const [archetypeCandidates, setArchetypeCandidates] = useState([])
  const [sets, setSets] = useState([
    { name: 'Base Set', current: 4, total: 102, percent: 4 },
    { name: 'Obsidian Flames', current: 1, total: 230, percent: 0.4 },
    { name: 'Twilight Masquerade', current: 2, total: 167, percent: 1 },
  ])
  const [investmentData, setInvestmentData] = useState(null)
  const [selectedCard, setSelectedCard] = useState(null)
  const [showInvestment, setShowInvestment] = useState(false)
  const [charizardVariants, setCharizardVariants] = useState({}) // Charizard 버전들 저장

  // 로컬스토리지 키
  const CACHE_KEY_PREFIX = 'pokemon_card_image_'
  const CACHE_KEY_VARIANTS = 'pokemon_card_variants_'
  const CACHE_EXPIRY_DAYS = 7

  // 카드명에서 # 번호 제거하고 기본 카드명 추출
  const normalizeCardName = (cardName) => {
    // "Charizard #6" -> "Charizard"
    // "Charizard EX #12" -> "Charizard EX"
    // "Charizard ex #123" -> "Charizard ex"
    const normalized = cardName.replace(/\s*#\d+\s*$/, '').trim()
    console.log(`📝 Normalized: "${cardName}" -> "${normalized}"`)
    return normalized
  }

  // Charizard 계열 카드인지 확인
  const isCharizardVariant = (cardName) => {
    const normalized = normalizeCardName(cardName).toLowerCase()
    return normalized.includes('charizard')
  }

  // 로컬스토리지에서 이미지 URL 가져오기
  const getCachedImage = (cacheKey) => {
    try {
      const cached = localStorage.getItem(CACHE_KEY_PREFIX + cacheKey)
      if (cached) {
        const { url, timestamp } = JSON.parse(cached)
        const now = Date.now()
        const expiry = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
        
        if (now - timestamp < expiry) {
          console.log(`✅ Cache hit: ${cacheKey}`)
          return url
        } else {
          localStorage.removeItem(CACHE_KEY_PREFIX + cacheKey)
          console.log(`⏰ Cache expired: ${cacheKey}`)
        }
      }
    } catch (error) {
      console.error(`Cache read error for ${cacheKey}:`, error)
    }
    return null
  }

  // 로컬스토리지에 이미지 URL 저장
  const setCachedImage = (cacheKey, url) => {
    try {
      const cacheData = {
        url,
        timestamp: Date.now()
      }
      localStorage.setItem(CACHE_KEY_PREFIX + cacheKey, JSON.stringify(cacheData))
      console.log(`💾 Cached: ${cacheKey}`)
    } catch (error) {
      console.error(`Cache write error for ${cacheKey}:`, error)
      if (error.name === 'QuotaExceededError') {
        clearOldCache()
        try {
          localStorage.setItem(CACHE_KEY_PREFIX + cacheKey, JSON.stringify({
            url,
            timestamp: Date.now()
          }))
        } catch (retryError) {
          console.error('Cache retry failed:', retryError)
        }
      }
    }
  }

  // Charizard 버전들을 로컬스토리지에서 가져오기
  const getCachedVariants = (cardName) => {
    try {
      const cached = localStorage.getItem(CACHE_KEY_VARIANTS + cardName)
      if (cached) {
        const { variants, timestamp } = JSON.parse(cached)
        const now = Date.now()
        const expiry = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
        
        if (now - timestamp < expiry) {
          console.log(`✅ Variants cache hit: ${cardName} (${variants.length} variants)`)
          return variants
        } else {
          localStorage.removeItem(CACHE_KEY_VARIANTS + cardName)
          console.log(`⏰ Variants cache expired: ${cardName}`)
        }
      }
    } catch (error) {
      console.error(`Variants cache read error for ${cardName}:`, error)
    }
    return null
  }

  // Charizard 버전들을 로컬스토리지에 저장
  const setCachedVariants = (cardName, variants) => {
    try {
      const cacheData = {
        variants,
        timestamp: Date.now()
      }
      localStorage.setItem(CACHE_KEY_VARIANTS + cardName, JSON.stringify(cacheData))
      console.log(`💾 Cached variants: ${cardName} (${variants.length} variants)`)
    } catch (error) {
      console.error(`Variants cache write error for ${cardName}:`, error)
      if (error.name === 'QuotaExceededError') {
        clearOldCache()
        try {
          localStorage.setItem(CACHE_KEY_VARIANTS + cardName, JSON.stringify({
            variants,
            timestamp: Date.now()
          }))
        } catch (retryError) {
          console.error('Variants cache retry failed:', retryError)
        }
      }
    }
  }

  // 오래된 캐시 삭제
  const clearOldCache = () => {
    try {
      const keys = Object.keys(localStorage)
      const cacheKeys = keys.filter(key => 
        key.startsWith(CACHE_KEY_PREFIX) || key.startsWith(CACHE_KEY_VARIANTS)
      )
      
      const sortedKeys = cacheKeys
        .map(key => {
          try {
            const data = JSON.parse(localStorage.getItem(key))
            return { key, timestamp: data.timestamp || 0 }
          } catch {
            return { key, timestamp: 0 }
          }
        })
        .sort((a, b) => a.timestamp - b.timestamp)
      
      const toDelete = Math.ceil(sortedKeys.length * 0.25)
      for (let i = 0; i < toDelete; i++) {
        localStorage.removeItem(sortedKeys[i].key)
      }
      console.log(`🗑️ Cleared ${toDelete} old cache entries`)
    } catch (error) {
      console.error('Cache cleanup error:', error)
    }
  }

  // Charizard 계열의 모든 버전 (최대 10개) 미리 로드
  const preloadCharizardVariants = async (cardName) => {
    const normalizedName = normalizeCardName(cardName)
    console.log(`🔥 Pre-loading all variants for: ${normalizedName}`)
    
    // 캐시 확인
    const cachedVariants = getCachedVariants(normalizedName)
    if (cachedVariants && cachedVariants.length > 0) {
      console.log(`✅ Using cached variants for ${normalizedName}`)
      return cachedVariants
    }

    // API 호출
    try {
      const response = await fetch(`http://127.0.0.1:5000/search?card=${encodeURIComponent(normalizedName)}`)
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }
      
      const data = await response.json()
      
      if (data.results && data.results.length > 0) {
        // 최대 10개까지만 가져오기
        const variants = data.results.slice(0, 10).map((result, idx) => ({
          index: idx,
          url: result.image.replace(/"/g, ''),
          setName: result.set_name || `Version ${idx + 1}`,
          cardName: result.name || normalizedName
        }))
        
        console.log(`✅ Loaded ${variants.length} variants for ${normalizedName}`)
        
        // 각 버전을 개별 캐시에도 저장
        variants.forEach(variant => {
          const cacheKey = `${normalizedName}_${variant.index}`
          setCachedImage(cacheKey, variant.url)
        })
        
        // 전체 버전 목록도 캐시
        setCachedVariants(normalizedName, variants)
        
        return variants
      } else {
        console.warn(`No results found for: ${normalizedName}`)
      }
    } catch (error) {
      console.error(`Failed to preload variants for ${normalizedName}:`, error)
    }
    return []
  }

  // 특정 인덱스의 Charizard 이미지 가져오기
  const getCharizardImage = (cardName, index = 0) => {
    const normalizedName = normalizeCardName(cardName)
    const variants = charizardVariants[normalizedName]
    
    if (!variants || variants.length === 0) {
      console.warn(`No variants available for ${normalizedName}`)
      return null
    }
    
    // 인덱스가 범위를 벗어나면 순환
    const actualIndex = index % variants.length
    console.log(`🎴 Getting ${normalizedName} image at index ${actualIndex}/${variants.length}`)
    return variants[actualIndex].url
  }

  // 일반 카드 이미지 가져오기
  const fetchCardImage = async (cardName) => {
    const normalizedName = normalizeCardName(cardName)
    
    // 캐시 확인
    const cachedUrl = getCachedImage(normalizedName)
    if (cachedUrl) {
      return cachedUrl
    }

    console.log(`🔍 Fetching from API: ${normalizedName}`)
    try {
      const response = await fetch(`http://127.0.0.1:5000/search?card=${encodeURIComponent(normalizedName)}`)
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }
      
      const data = await response.json()
      
      if (data.results && data.results.length > 0) {
        const imageUrl = data.results[0].image.replace(/"/g, '')
        setCachedImage(normalizedName, imageUrl)
        return imageUrl
      } else {
        console.warn(`No results found for: ${normalizedName}`)
      }
    } catch (error) {
      console.error(`Failed to fetch image for ${normalizedName}:`, error)
    }
    return null
  }

  // 투자 추천 API 호출
  const fetchInvestmentRecommendations = async (cardName) => {
    try {
      const response = await fetch('http://127.0.0.1:5000/api/investment/recommend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          card_name: cardName,
          budget: 5000,
          num_recommendations: 5
        })
      })
      const data = await response.json()
      
      if (data.success) {
        console.log('Investment recommendations:', data)
        setInvestmentData(data)
        setSelectedCard(cardName)
        setShowInvestment(true)
        
        // 투자 추천 카드 이미지 설정 (인덱스 1부터 순차적으로)
        const newImages = {}
        data.recommendations.forEach((rec, idx) => {
          const imageIndex = idx + 1 // 1부터 시작
          const imageKey = `${rec.card_name}_invest_${idx}`
          
          if (isCharizardVariant(rec.card_name)) {
            const imageUrl = getCharizardImage(rec.card_name, imageIndex)
            if (imageUrl) {
              newImages[imageKey] = imageUrl
              console.log(`✅ Set investment image for ${rec.card_name} at index ${imageIndex}`)
            }
          }
        })
        
        setCardImages(prev => ({ ...prev, ...newImages }))
      } else {
        console.error('Investment API Error:', data.error)
      }
    } catch (error) {
      console.error('Failed to fetch investment recommendations:', error)
    }
  }

  // 아키타입 감지 API 호출
  const detectArchetype = async (userCards) => {
    try {
      const response = await fetch('http://127.0.0.1:5000/api/deck/detect-archetype', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_cards: userCards
        })
      })
      const data = await response.json()
      
      if (data.success) {
        console.log('Archetype detected:', data)
        setDetectedArchetype(data.detected_archetype)
        setArchetypeCandidates(data.all_candidates || [])
        
        if (data.all_candidates && data.all_candidates.length > 0) {
          const topCandidates = data.all_candidates.slice(0, 3)
          const newSets = topCandidates.map(candidate => ({
            name: candidate.archetype,
            current: userCards.length,
            total: candidate.deck_count * 30,
            percent: Math.round(candidate.similarity * 100)
          }))
          setSets(newSets)
        }
        
        return data
      } else {
        console.error('Archetype detection error:', data.error)
      }
    } catch (error) {
      console.error('Failed to detect archetype:', error)
    }
    return null
  }

  // 추천 API 호출
  const fetchRecommendations = async (userCards) => {
    try {
      const response = await fetch('http://127.0.0.1:5000/api/deck/recommend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_cards: userCards,
          top_k: 10,
          auto_detect: true
        })
      })
      const data = await response.json()
      
      if (data.success) {
        console.log('Recommendations received:', data)
        setDetectedArchetype(data.detected_archetype || data.archetype)
        setCompletionData(data.completion)
        
        const formattedRecs = data.recommendations.slice(0, 6).map(rec => ({
          emoji: '🎴',
          name: rec.card_name,
          set: `${data.archetype} 덱`,
          rarity: rec.adoption_rate >= 80 ? '✨ Essential' : '🎴 Recommended',
          completion: `덱 완성도 +${(rec.score * 10).toFixed(1)}%`,
          price: '가격 정보 없음',
          recent: '-',
          trend: '-',
          trendUp: true,
          reasons: {
            completion: `+${(rec.score * 100).toFixed(1)}%`,
            evolution: 'N/A',
            rarity: rec.adoption_rate >= 80 ? '높음' : '중간',
            priority: rec.rank <= 3 ? '최상' : rec.rank <= 6 ? '상' : '중',
          },
          apiData: rec
        }))
        
        setRecommendations(formattedRecs)
        
        // 추천 카드 이미지 로드
        const newImages = {}
        for (const rec of formattedRecs) {
          if (isCharizardVariant(rec.name)) {
            const normalizedName = normalizeCardName(rec.name)
            
            // charizardVariants에 해당 카드가 있는지 확인
            if (charizardVariants[normalizedName] && charizardVariants[normalizedName].length > 0) {
              // variants가 이미 로드되어 있으면 첫 번째 이미지 사용
              const imageUrl = getCharizardImage(rec.name, 0)
              if (imageUrl) {
                newImages[`${rec.name}_recommend`] = imageUrl
                console.log(`✅ Set recommendation image for ${rec.name} at index 0 (from preloaded)`)
              }
            } else {
              // variants가 없으면 즉시 로드
              console.log(`⚠️ Variants not found for ${normalizedName}, loading now...`)
              const variants = await preloadCharizardVariants(rec.name)
              if (variants.length > 0) {
                // 로드된 variants를 state에 업데이트
                setCharizardVariants(prev => ({
                  ...prev,
                  [normalizedName]: variants
                }))
                // 첫 번째 이미지 사용
                newImages[`${rec.name}_recommend`] = variants[0].url
                console.log(`✅ Set recommendation image for ${rec.name} at index 0 (newly loaded)`)
              }
            }
          } else {
            const imageUrl = await fetchCardImage(rec.name)
            if (imageUrl) {
              newImages[`${rec.name}_recommend`] = imageUrl
            }
          }
        }
        
        setCardImages(prev => ({ ...prev, ...newImages }))
      } else {
        console.error('API Error:', data.error)
      }
    } catch (error) {
      console.error('Failed to fetch recommendations:', error)
    }
  }
  const collection = [
    { emoji: '🔥', name: 'Charmander', set: 'Base Set' },
    { emoji: '🔥', name: 'Charmeleon', set: 'Base Set' },
    { emoji: '🦅', name: 'Pidgeot', set: 'Base Set' },
    { emoji: '🦅', name: 'Pidgeotto', set: 'Base Set' },
    { emoji: '🦅', name: 'Pidgeot ex', set: 'Obsidian Flames' },
    { emoji: '🔥', name: 'Fire Energy', set: 'Energy Card' },
    { emoji: '🍪', name: 'Buddy-Buddy Poffin', set: 'Twilight Masquerade' },
    { emoji: '💜', name: 'Fezandipiti ex', set: 'Twilight Masquerade' },
    { emoji: '👤', name: 'Boss\'s Orders', set: 'Trainer Card' },
    { emoji: '⚪', name: 'Ultra Ball', set: 'Trainer Card' },
    { emoji: '👤', name: 'Arven', set: 'Trainer Card' },
    { emoji: '🍬', name: 'Rare Candy', set: 'Trainer Card' },
    { emoji: '🎣', name: 'Super Rod', set: 'Trainer Card' },
    { emoji: '👤', name: 'Iono', set: 'Trainer Card' },
  ]

  // 초기 로드
  useEffect(() => {
    const initializeApp = async () => {
      console.log('🚀 Initializing app...')
      
      // 1. Charizard 계열 카드들의 모든 버전 미리 로드
      console.log('🔥 Pre-loading Charizard variants...')
      const charizardCards = ['Charizard', 'Charizard ex', 'Charizard EX']
      const variantsMap = {}
      
      for (const cardName of charizardCards) {
        const variants = await preloadCharizardVariants(cardName)
        if (variants.length > 0) {
          variantsMap[cardName] = variants
        }
      }
      
      setCharizardVariants(variantsMap)
      console.log(`✅ Loaded Charizard variants:`, Object.keys(variantsMap))
      
      // 2. 보유 카드 이미지 로드
      console.log('📥 Loading collection images...')
      const collectionImages = {}
      for (const card of collection) {
        const imageUrl = await fetchCardImage(card.name)
        if (imageUrl) {
          collectionImages[card.name] = imageUrl
        }
      }
      setCardImages(collectionImages)
      
      // 3. 아키타입 감지
      console.log('🔍 Detecting archetype...')
      const userCardNames = collection.map(c => c.name)
      const detectionResult = await detectArchetype(userCardNames)
      
      // 4. 추천 API 호출
      if (detectionResult) {
        console.log('💡 Fetching recommendations...')
        await fetchRecommendations(userCardNames)
      }
      
      setLoading(false)
      console.log('✅ App initialized')
    }

    initializeApp()
  }, [])

  const stats = [
    { icon: '💎', value: '14', label: '보유 카드' },
    { icon: '⭐', value: completionData ? Math.round((1 - completionData.before.overall) * 100) : '286', label: '필요 카드' },
    { icon: '🏆', value: '3', label: '울트라 레어' },
    { icon: '✨', value: '2', label: 'EX 카드' },
  ]

  const filters = ['전체', 'Base Set', 'Obsidian Flames', 'Twilight Masquerade', 'Trainer Cards']

  return (
    <div className="app">
      <div className="container">
        {/* Header */}
        <div className="header">
          <div className="user-section">
            <div className="avatar">
              <img 
                src="pika.jpg" 
                alt="User Avatar" 
                className="avatar-image"
              />
            </div>
            <div className="user-info">
              <h1>Article</h1>
              <p>당신의 포켓몬 카드 여정을 완성하세요</p>
            </div>
          </div>
        </div>

        {/* Completion Panel */}
        <div className="completion-panel">
          <div className="completion-header">
            <h2 className="completion-title">전체 완성도</h2>
            <div className="completion-percent">
              {completionData ? Math.round(completionData.before.overall * 100) : 5}%
            </div>
          </div>
          <div className="progress-bar-container">
            <div 
              className="progress-bar" 
              style={{ width: `${completionData ? completionData.before.overall * 100 : 5}%` }}
            ></div>
          </div>
          <div className="completion-stats">
            {stats.map((stat, index) => (
              <div key={index} className="stat-item">
                <div className="stat-value">{stat.value}</div>
                <div className="stat-label">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Set Completion */}
        <div className="section">
          <h2 className="section-title">📊 추천 아키타입 후보</h2>
          <p className="section-subtitle">
            AI가 분석한 결과, 다음 아키타입들과 유사합니다
            {archetypeCandidates.length > 0 && (
              <span style={{ color: '#667eea', marginLeft: '0.5rem' }}>
                (상위 {archetypeCandidates.length}개)
              </span>
            )}
          </p>

          {sets.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#666' }}>
              <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>🔍</div>
              <div>AI가 아키타입을 분석하는 중입니다...</div>
            </div>
          ) : (
            sets.map((set, index) => (
              <div key={index} className="set-completion">
                <div className="set-header">
                  <div className="set-name">
                    {index === 0 && '🥇 '}
                    {index === 1 && '🥈 '}
                    {index === 2 && '🥉 '}
                    {set.name}
                  </div>
                  <div className="set-progress">
                    유사도: {set.percent}%
                    {archetypeCandidates[index] && (
                      <span style={{ marginLeft: '1rem', fontSize: '0.9rem', color: '#999' }}>
                        ({archetypeCandidates[index].deck_count}개 덱 분석)
                      </span>
                    )}
                  </div>
                </div>
                <div className="set-bar">
                  <div className="set-bar-fill" style={{ width: `${set.percent}%` }}></div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Recommendations */}
        <div className="section">
          <h2 className="section-title">
            ✨ 컬렉션 완성을 위한 추천
            {detectedArchetype && (
              <span style={{ fontSize: '1rem', color: '#667eea', marginLeft: '1rem' }}>
                ({detectedArchetype} 덱)
              </span>
            )}
          </h2>
          <p className="section-subtitle">
            {detectedArchetype 
              ? `AI가 분석한 결과, ${detectedArchetype} 덱을 구축 중이신 것 같습니다!`
              : '당신의 완성도를 높이기 위해 필요한 카드들입니다'
            }
          </p>

          <div className="filter-section">
            {filters.map((filter) => (
              <button
                key={filter}
                className={`filter-chip ${activeFilter === filter ? 'active' : ''}`}
                onClick={() => setActiveFilter(filter)}
              >
                {filter}
              </button>
            ))}
          </div>

          <div className="recommend-grid">
            {loading || recommendations.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3rem' }}>
                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⏳</div>
                <div style={{ color: '#666' }}>AI가 당신의 덱을 분석하고 있습니다...</div>
              </div>
            ) : (
              recommendations.slice(0, 3).map((card, index) => (
                <div 
                  key={index} 
                  className="recommend-card"
                  onClick={() => {
                    if (isCharizardVariant(card.name)) {
                      fetchInvestmentRecommendations(card.name)
                    }
                  }}
                  style={{ cursor: isCharizardVariant(card.name) ? 'pointer' : 'default' }}
                >
                  <div className="need-badge">💜 필요한 카드</div>
                  {isCharizardVariant(card.name) && (
                    <div className="clickable-badge">
                      💰 투자 정보 보기
                    </div>
                  )}
                  <div className="card-image-wrapper">
                    <div className="completion-indicator">{card.completion}</div>
                    {cardImages[`${card.name}_recommend`] ? (
                      <img 
                        src={cardImages[`${card.name}_recommend`]} 
                        alt={card.name}
                        className="card-image-real"
                      />
                    ) : (
                      <div className="card-image">{card.emoji}</div>
                    )}
                  </div>
                  <div className="card-info">
                    <h3 className="card-name">{card.name}</h3>
                    <p className="card-set">{card.set}</p>
                    <span className="rarity-tag">{card.rarity}</span>
                  </div>
                  <div className="missing-info">
                    <div className="missing-title">이 카드가 필요한 이유</div>
                    <div className="missing-stats">
                      <div className="missing-item">
                        <span>추천 점수</span>
                        <span>{card.apiData ? (card.apiData.score * 100).toFixed(0) : card.reasons.completion}</span>
                      </div>
                      <div className="missing-item">
                        <span>채택률</span>
                        <span>{card.apiData ? `${card.apiData.adoption_rate.toFixed(0)}%` : card.reasons.evolution}</span>
                      </div>
                      <div className="missing-item">
                        <span>평균 투입</span>
                        <span>{card.apiData ? `${card.apiData.avg_count.toFixed(1)}장` : card.reasons.rarity}</span>
                      </div>
                      <div className="missing-item">
                        <span>우선순위</span>
                        <span>{card.reasons.priority}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    className="action-button"
                    onClick={(e) => {
                      e.stopPropagation()
                      alert(`"${card.name}"를 구매 고려 목록에 추가했습니다!`)
                    }}
                  >
                    구매 고려 목록에 추가
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Investment Recommendations Panel */}
        {showInvestment && investmentData && (
          <div className="investment-panel">

            {/* Portfolio Metrics */}
            <div className="portfolio-metrics">

              {/* 투자 추천 카드 미리보기 - 상위 3개 */}
              <div className="metric-preview-cards">
                <h3 className="preview-title">💎 Top 3 추천 카드</h3>
                <div className="preview-grid">
                  {investmentData.recommendations.slice(0, 3).map((rec, index) => {
                    const imageKey = `${rec.card_name}_invest_${index}`
                    return (
                      <div key={index} className="preview-card">
                        <div className="preview-rank">#{rec.rank}</div>
                        <div className="preview-image">
                          {cardImages[imageKey] ? (
                            <img 
                              src={cardImages[imageKey]} 
                              alt={rec.card_name}
                              className="preview-image-real"
                            />
                          ) : (
                            <div className="preview-placeholder">
                              <div className="preview-loading">🔍</div>
                              <div className="preview-loading-text">이미지 로딩중...</div>
                            </div>
                          )}
                        </div>
                        <div className="preview-info">
                          <div className="preview-name">{rec.card_name}</div>
                          <div className="preview-version">Edition {index + 2}</div>
                          <div className="preview-stats">
                            <span className="preview-price">${rec.current_price.toFixed(2)}</span>
                          </div>
                          <div className="preview-grade">{rec.grade}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

                  <div className="investment-section-title">
                    <h3>다른 시리즈의 합리적 상품</h3>
                    <p>AI가 분석한 모든 투자 기회를 확인하세요</p>
                  </div>
                  
                  <div className="investment-grid">
                    {investmentData.recommendations.slice(0, 4).map((rec, index) => {
                    const imageKey = `${rec.card_name}_invest_${index}`
                    return (
                      <div key={index} className="investment-card">
                      <div className="investment-rank">#{rec.rank}</div>
                      <div className="investment-version-badge">
                        Edition {index + 2}
                      </div>
                      <div className="investment-card-image">
                        {cardImages[imageKey] ? (
                        <img 
                          src={cardImages[imageKey]} 
                          alt={rec.card_name}
                          className="investment-image-real"
                        />
                        ) : (
                        <div className="investment-placeholder">💎</div>
                        )}
                      </div>
                      <div className="investment-details">
                        <h3 className="investment-card-name">{rec.card_name}</h3>
                        <div className="investment-grade">{rec.grade}</div>
                        
                        <div className="investment-price-section">
                        <div className="investment-price-row">
                          <span className="investment-price-label">현재 가격</span>
                          <span className="investment-price-amount">
                          ${rec.current_price.toFixed(2)}
                          </span>
                        </div>

                        </div>

                        <div className="investment-confidence">
                        <div className="confidence-label">
                          <span>신뢰도</span>
                          <span className="confidence-value">
                          {(rec.confidence * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="confidence-bar">
                          <div 
                          className="confidence-fill"
                          style={{ width: `${rec.confidence * 100}%` }}
                          ></div>
                        </div>
                        </div>

                        <div className="investment-metrics">
                        <div className="metric-item">
                          <span className="metric-name">Apriori</span>
                          <span className="metric-score">
                          {(rec.explanation.apriori_score * 100).toFixed(0)}
                          </span>
                        </div>
                        <div className="metric-item">
                          <span className="metric-name">Momentum</span>
                          <span className="metric-score">
                          {(rec.explanation.momentum_score * 100).toFixed(0)}
                          </span>
                        </div>
                        <div className="metric-item">
                          <span className="metric-name">Risk</span>
                          <span className={`metric-risk ${rec.risk_level}`}>
                          {rec.risk_level}
                          </span>
                        </div>
                        </div>

                        <button className="investment-buy-button">
                        구매하기
                        </button>
                      </div>
                      </div>
                    )
                    })}
                  </div>

                  <div className="investment-footer">
                    <div className="footer-note">
                    ⚠️ 이 정보는 투자 참고용이며, 실제 투자 결정은 신중하게 하시기 바랍니다.
                    </div>
                    <div className="computation-time">
                    분석 시간: {investmentData.computation_time_seconds.toFixed(3)}초
                    </div>
                  </div>
                  </div>
                )}
        <div className="section">
          <h2 className="section-title">🏆 보유 중인 카드</h2>
          <p className="section-subtitle">현재 소장하고 있는 카드들입니다</p>

          <div className="collection-grid">
            {collection.map((card, index) => (
              <div key={index} className="collection-card">
                <div className="collection-image">
                  {cardImages[card.name] ? (
                    <img 
                      src={cardImages[card.name]} 
                      alt={card.name}
                      className="collection-image-real"
                    />
                  ) : (
                    card.emoji
                  )}
                </div>
                <h3 className="collection-name">{card.name}</h3>
                <p className="collection-set">{card.set}</p>
                <span className="owned-tag">✓ 보유중</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default App